import Foundation
import XCTest

@testable import KnoloVerify

final class KnowledgeImageTests: XCTestCase {
  private static let conformance = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent()
    .appendingPathComponent("../../../../conformance/v5")
    .standardizedFileURL

  private func fixture(_ name: String) throws -> [UInt8] {
    let url = Self.conformance.appendingPathComponent("\(name).fixture.base64")
    let text = try String(contentsOf: url, encoding: .utf8)
    let data = try XCTUnwrap(Data(base64Encoded: text.trimmingCharacters(in: .whitespacesAndNewlines)))
    return Array(data)
  }

  /// Roots produced by `mountKnowledgeImageV5` from `@knolo/core` for the shared fixtures.
  func testSharedFixturesMatchTypeScriptRoots() throws {
    let expected: [(String, String, String, Int)] = [
      ("knowledge-image-v5", "bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694",
       "7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177", 1),
      ("migrated-legacy-v3", "e49edad45514b6ca08f2d350a094ff7750bfc7b833ac8b2ed17ddf7cafd3037c",
       "4ee08bfac62b877b6b3cd82adbc6c578102d6643b061ce1e11f3b34032774611", 5),
      ("migrated-v4-claims-agents", "fbd098cf220b414a1dea60fe237da2bfbe4728831db6bd6f43b3c8125987d059",
       "859ce7f6714a2557b0d24f826486c2e6505fb92393a089285e9b8b6cca96726f", 7),
      ("transaction-snapshot", "c9ef511f748fe0e15191ff9020c4d3eb00e09da1b5088319c6ec3215e4868eb6",
       "c0c6d24c1be3e74cc004ccc83b15ed16ffaf342215db426199fbad535f44076e", 2),
    ]
    for (name, state, commit, count) in expected {
      let image = try KnowledgeImage(verifying: fixture(name))
      XCTAssertEqual(image.stateRoot, "sha256-\(state)", name)
      XCTAssertEqual(image.commitDigest, "sha256-\(commit)", name)
      XCTAssertEqual(image.objects.count, count, name)
      XCTAssertEqual(image.eventCount, count, name)
    }
  }

  func testEveryFlippedByteAfterTheSuperblocksIsRejected() throws {
    let original = try fixture("knowledge-image-v5")
    for offset in (16 + 2 * 128)..<original.count {
      var data = original
      data[offset] ^= 0x01
      XCTAssertThrowsError(try KnowledgeImage(verifying: data), "offset \(offset)")
    }
  }

  func testTruncatedImagesAreRejected() throws {
    let original = try fixture("knowledge-image-v5")
    for length in 0..<original.count {
      XCTAssertThrowsError(try KnowledgeImage(verifying: original.prefix(length)), "length \(length)")
    }
  }

  func testNonCanonicalCBORIsRejected() {
    let cases: [String: [UInt8]] = [
      "long length": [0x18, 0x01],
      "indefinite array": [0x9f, 0xff],
      "unsorted map": [0xa2, 0x61, 0x62, 0x01, 0x61, 0x61, 0x02],
      "duplicate key": [0xa2, 0x61, 0x61, 0x01, 0x61, 0x61, 0x02],
      "float": [0xf9, 0x3c, 0x00],
      "trailing byte": [0x00, 0x00],
      "invalid UTF-8": [0x61, 0xff],
      "huge array": [0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
      "too deep": Array(repeating: 0x81, count: 33) + [0x00],
    ]
    for (name, bytes) in cases {
      XCTAssertThrowsError(try CBOR.decode(bytes[...]), name)
    }
  }

  func testCanonicallyEquivalentKeysStayDistinct() throws {
    let bytes: [UInt8] = [0xa2, 0x63, 0x65, 0xcc, 0x81, 0x01, 0x62, 0xc3, 0xa9, 0x02]
    XCTAssertEqual(try CBOR.decode(bytes[...]).encoded(), bytes)
  }
}
