import Flutter
import UIKit
import XCTest

final class RunnerTests: XCTestCase {
  @MainActor
  func testRunnerLoadsTheFlutterApplication() throws {
    let delegate = try XCTUnwrap(UIApplication.shared.delegate as? FlutterAppDelegate)
    XCTAssertTrue(delegate.window?.rootViewController is FlutterViewController)
    XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String, "Rancak Trip")
  }
}
