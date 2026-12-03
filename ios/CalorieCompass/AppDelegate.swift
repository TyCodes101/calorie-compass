//
//  AppDelegate.swift
//  CalorieCompass
//
//  Created for Phase 2A by Peter 🧠
//
import UIKit

class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        AppErrorReporter.shared.start()
        return true
    }
}
