//
//  CalorieCompassApp.swift
//  CalorieCompass
//
//  Created for Phase 2A by Peter 🧠
//
import SwiftUI

@main
struct CalorieCompassApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    private let testDefaults: UserDefaults?

    init() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--macromesh-onboarding-testing") {
            testDefaults = UserDefaults(suiteName: "macroMesh.onboarding.test.\(UUID())")
        } else {
            testDefaults = nil
        }
        #else
        testDefaults = nil
        #endif
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .defaultAppStorage(testDefaults ?? .standard)
        }
    }
}
