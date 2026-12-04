// StabilitySupport.swift
// Calorie Compass iOS — Phase 4D stabilization helpers
//
// Lightweight reliability and observability boundaries only. No analytics SDK,
// crash-reporting SDK, secrets, or production telemetry claims are added here.

import Foundation
import MetricKit
import Network
import SwiftUI

@MainActor
final class NetworkMonitor: ObservableObject {
    static let shared = NetworkMonitor()
    @Published private(set) var isOnline = true
    @Published private(set) var isExpensive = false
    private let monitor = NWPathMonitor()
    private var pendingUpdate: Task<Void, Never>?

    private init() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            let expensive = path.isExpensive
            Task { @MainActor in self?.update(online: online, expensive: expensive) }
        }
        monitor.start(queue: DispatchQueue(label: "MacroMesh.network"))
    }

    private func update(online: Bool, expensive: Bool) {
        pendingUpdate?.cancel()
        isExpensive = expensive
        if online {
            isOnline = true
        } else {
            pendingUpdate = Task {
                try? await Task.sleep(for: .seconds(2))
                if !Task.isCancelled { isOnline = false }
            }
        }
    }
}

struct OfflineStatusBanner: View {
    @ObservedObject private var network = NetworkMonitor.shared

    var body: some View {
        if !network.isOnline {
            Label("Offline. Reconnect to refresh or save.", systemImage: "wifi.slash")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 10))
        }
    }
}

enum BackendRetryPolicy {
    static func shouldRetry(method: String?, status: Int? = nil, error: Error? = nil) -> Bool {
        guard method == "GET" else { return false }
        if let status { return [502, 503, 504].contains(status) }
        guard let error else { return false }
        return BackendService.mapTransportError(error) == .offline
    }
}

final class AppErrorReporter: NSObject, MXMetricManagerSubscriber {
    static let shared = AppErrorReporter()
    static let preferenceKey = "macroMesh.shareDiagnostics"
    private let queue = DispatchQueue(label: "MacroMesh.diagnostics")
    private var entries: [[String: Any]] = []
    private var flushScheduled = false

    func start() { MXMetricManager.shared.add(self) }

    func backendFailure(path: String, status: Int) {
        // Only fixed categories are sent. URLs and user identifiers stay on the phone.
        let route = switch path {
        case "/api/dashboard": "dashboard"
        case "/api/meals": "meals"
        case "/api/meal-assistant": "assistant"
        case "/api/food-search", "/api/barcode-lookup": "search"
        case "/api/profile": "profile"
        case "/api/session", "/api/session/guest": "session"
        default: "other"
        }
        record(["kind": "backend", "route": route, "status": status])
    }

    func didReceive(_ payloads: [MXDiagnosticPayload]) {
        for payload in payloads {
            for crash in payload.crashDiagnostics?.prefix(4) ?? [] {
                record(["kind": "crash", "signal": crash.signal?.intValue ?? 0,
                        "exception": crash.exceptionType?.intValue ?? 0,
                        "frameOffsets": Self.appFrameOffsets(crash.callStackTree)])
            }
            for hang in payload.hangDiagnostics?.prefix(4) ?? [] {
                let ms = hang.hangDuration.converted(to: .milliseconds).value
                guard ms.isFinite else { continue }
                record(["kind": "hang", "durationMs": Int(max(0, min(ms, 3_600_000))),
                        "frameOffsets": Self.appFrameOffsets(hang.callStackTree)])
            }
        }
    }

    private static func appFrameOffsets(_ stack: MXCallStackTree) -> [Int] {
        guard let summary = try? JSONSerialization.jsonObject(with: stack.jsonRepresentation()) else { return [] }
        var pending: [Any] = [summary]
        var offsets: [Int] = []
        while let value = pending.popLast(), offsets.count < 8 {
            if let frames = value as? [Any] {
                pending.append(contentsOf: frames.reversed())
            } else if let frame = value as? [String: Any] {
                if frame["binaryName"] as? String == "MacroMesh",
                   let offset = frame["offsetIntoBinaryTextSegment"] as? Int, offset >= 0 {
                    offsets.append(offset)
                }
                for key in ["callStacks", "callStackRootFrames", "subFrames"] {
                    if let child = frame[key] { pending.append(child) }
                }
            }
        }
        return offsets
    }

    private func record(_ entry: [String: Any]) {
        guard UserDefaults.standard.bool(forKey: Self.preferenceKey) else { return }
        queue.async { [self] in
            if entries.count < 12 { entries.append(entry) }
            guard !flushScheduled else { return }
            flushScheduled = true
            queue.asyncAfter(deadline: .now() + 60) { [self] in flush() }
        }
    }

    private func flush() {
        flushScheduled = false
        let events = entries
        entries.removeAll()
        guard UserDefaults.standard.bool(forKey: Self.preferenceKey), !events.isEmpty else { return }
        let os = ProcessInfo.processInfo.operatingSystemVersion
        var request = URLRequest(url: BackendService.baseURL.appendingPathComponent("api/diagnostics"))
        request.httpMethod = "POST"
        request.timeoutInterval = 8
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("ios", forHTTPHeaderField: "X-Calorie-Compass-Client")
        request.httpBody = try? JSONSerialization.data(withJSONObject: [
            "appVersion": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0",
            "build": Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "0",
            "osVersion": "\(os.majorVersion).\(os.minorVersion).\(os.patchVersion)",
            "events": events
        ])
        guard request.httpBody != nil else { return }
        URLSession.shared.dataTask(with: request) { _, _, _ in }.resume()
    }
}

enum AppStabilityEvent: Equatable {
    case networkFailure(screen: String, message: String)
    case retry(screen: String)
    case duplicateSubmissionBlocked(screen: String)
    case unsupportedFeature(feature: String)
}

protocol AppStabilityReporting {
    func record(_ event: AppStabilityEvent)
}

struct ConsoleStabilityReporter: AppStabilityReporting {
    func record(_ event: AppStabilityEvent) {
        #if DEBUG
        print("[stability] \(event)")
        #endif
    }
}

struct RetryCopy {
    static func offlineMessage(action: String) -> String {
        "We couldn’t \(action) because the network is unavailable. Your current screen is safe; reconnect and try again."
    }

    static func nonDestructiveFailure(action: String, error: Error) -> String {
        "We couldn’t \(action). Nothing was deleted or overwritten. \(error.localizedDescription)"
    }

    static func recoveryMessage(action: String, error: Error) -> String {
        "We’re setting things up and couldn’t \(action) yet. Your guest session is safe — try again in a moment. \(error.localizedDescription)"
    }
}
