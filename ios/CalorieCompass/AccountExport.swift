import Foundation
import SwiftUI
import UIKit

struct AccountExportFile {
    let data: Data
    let contentDisposition: String?

    func writeTemporaryCopy(
        under root: URL = PreparedAccountExport.root,
        now: Date = Date()
    ) throws -> PreparedAccountExport {
        let directory = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let url = directory.appendingPathComponent(Self.filename(from: contentDisposition, now: now))
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            return PreparedAccountExport(url: url)
        } catch {
            try? FileManager.default.removeItem(at: directory)
            throw error
        }
    }

    static func filename(from header: String?, now: Date = Date()) -> String {
        var extended: String?
        var quoted: String?
        var bare: String?
        if let header {
            let range = NSRange(header.startIndex..<header.endIndex, in: header)
            for match in parameters.matches(in: header, range: range) {
                guard let nameRange = Range(match.range(at: 1), in: header) else { continue }
                let name = header[nameRange].lowercased()
                let quotedRange = Range(match.range(at: 2), in: header)
                let valueRange = quotedRange ?? Range(match.range(at: 3), in: header)
                guard let valueRange else { continue }
                let value = String(header[valueRange]).trimmingCharacters(in: .whitespaces)
                if name == "filename*" {
                    let parts = value.split(separator: "'", maxSplits: 2, omittingEmptySubsequences: false)
                    if parts.count == 3, parts[0].lowercased() == "utf-8" {
                        extended = String(parts[2]).removingPercentEncoding
                    }
                } else if name == "filename" {
                    if quotedRange != nil {
                        quoted = value
                    } else {
                        bare = value
                    }
                }
            }
        }

        for candidate in [extended, quoted, bare].compactMap({ $0 }) {
            let path = candidate.replacingOccurrences(of: "\\", with: "/")
            guard let component = path.split(separator: "/", omittingEmptySubsequences: false).last else { continue }
            var safe = String(component).replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "", options: .regularExpression)
            safe = safe.replacingOccurrences(of: #"\.{2,}"#, with: "", options: .regularExpression)
            safe = safe.replacingOccurrences(of: #"^\.+"#, with: "", options: .regularExpression)
            if safe.lowercased().hasSuffix(".json") { safe.removeLast(5) }
            guard !safe.isEmpty else { continue }
            return String(safe.prefix(180)) + ".json"
        }

        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return "macromesh-export-\(formatter.string(from: now)).json"
    }

    private static let parameters = try! NSRegularExpression(
        pattern: #"(?:^|;)\s*([^=;\s]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;"]*))\s*(?=;|$)"#
    )
}

struct PreparedAccountExport: Identifiable {
    static let root = FileManager.default.temporaryDirectory.appendingPathComponent("AccountExport", isDirectory: true)

    let url: URL
    var id: URL { url }

    func remove() {
        try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
    }

    static func removeAll() {
        try? FileManager.default.removeItem(at: root)
    }
}

@MainActor
struct AccountExportSharePresenter: UIViewControllerRepresentable {
    let export: PreparedAccountExport?
    let onFinish: (Error?) -> Void

    func makeUIViewController(context: Context) -> UIViewController {
        let anchor = UIViewController()
        anchor.view.isUserInteractionEnabled = false
        return anchor
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func updateUIViewController(_ anchor: UIViewController, context: Context) {
        guard let export, context.coordinator.activeID != export.id else { return }
        let coordinator = context.coordinator
        coordinator.activeID = export.id
        Task { @MainActor in
            guard anchor.view.window != nil, anchor.presentedViewController == nil else {
                coordinator.activeID = nil
                export.remove()
                onFinish(BackendError.server("The share sheet couldn’t open. Try again."))
                return
            }

            let activity = UIActivityViewController(activityItems: [export.url], applicationActivities: nil)
            if anchor.traitCollection.userInterfaceIdiom == .pad ||
                anchor.traitCollection.horizontalSizeClass == .regular {
                activity.modalPresentationStyle = .popover
            }
            if let popover = activity.popoverPresentationController {
                popover.sourceView = anchor.view
                popover.sourceRect = anchor.view.bounds
            }
            activity.completionWithItemsHandler = { _, _, _, error in
                Task { @MainActor in
                    coordinator.activeID = nil
                    export.remove()
                    onFinish(error == nil ? nil : BackendError.server("The export couldn’t be shared. Try again."))
                }
            }
            anchor.present(activity, animated: true)
        }
    }

    @MainActor
    final class Coordinator {
        var activeID: URL?
    }
}
