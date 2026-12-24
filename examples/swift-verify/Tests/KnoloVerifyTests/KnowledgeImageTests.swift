import CryptoKit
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

  /// Packs already published under `examples/`, checked against their own `pins.json`.
  func testPublishedPacksMatchTheirPins() throws {
    struct Pins: Decodable {
      struct Pin: Decodable {
        let sha256: String
        let stateRoot: String
      }
      let scopes: [String: Pin]
    }
    let examples = Self.conformance.appendingPathComponent("../../examples").standardizedFileURL
    for name in [
      "eu-ai-act-engineering-readiness-pack", "solana-token-2022-security-pack", "windows-node-ci-pack",
    ] {
      let folder = examples.appendingPathComponent("\(name)/verification")
      let pins = try JSONDecoder().decode(
        Pins.self, from: Data(contentsOf: folder.appendingPathComponent("pins.json")))
      let pin = try XCTUnwrap(pins.scopes["skills"], name)
      let data = try Data(contentsOf: folder.appendingPathComponent("skills.v5"))
      let image = try KnowledgeImage(verifying: data, stateRoot: pin.stateRoot, sha256: pin.sha256)
      XCTAssertFalse(image.objects.isEmpty, name)
    }
  }

  func testWrongPinsAreRejected() throws {
    let data = try fixture("knowledge-image-v5")
    let root = try KnowledgeImage(verifying: data).stateRoot
    let other = "sha256-" + String(repeating: "0", count: 64)
    XCTAssertNoThrow(try KnowledgeImage(verifying: data, stateRoot: root))
    XCTAssertThrowsError(try KnowledgeImage(verifying: data, stateRoot: other))
    XCTAssertThrowsError(try KnowledgeImage(verifying: data, stateRoot: root, sha256: other))
    // A valid image of the same state with different bytes still fails the byte pin.
    let padded = data + segment(kind: 200, payload: [1])
    let pin = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    XCTAssertNoThrow(try KnowledgeImage(verifying: padded, stateRoot: root))
    XCTAssertThrowsError(try KnowledgeImage(verifying: padded, stateRoot: root, sha256: pin))
  }

  func testOptionalSegmentsAreStillChecked() throws {
    let data = try fixture("knowledge-image-v5")
    XCTAssertNoThrow(try KnowledgeImage(verifying: data + segment(kind: 200, payload: [1, 2])))
    XCTAssertThrowsError(try KnowledgeImage(verifying: data + segment(kind: 100, payload: [1, 2])))
    var damaged = segment(kind: 200, payload: [1, 2])
    damaged[damaged.count - 1] ^= 1
    XCTAssertThrowsError(try KnowledgeImage(verifying: data + damaged))
    // Setting a flag must not switch the digest check off.
    damaged[6] = 1
    XCTAssertThrowsError(try KnowledgeImage(verifying: data + damaged))
  }

  /// Every digest in these images is recomputed, so only the field rules can reject them.
  func testResignedCommitsMustStillBeWellFormed() throws {
    let data = try fixture("knowledge-image-v5")
    let parent = CBOR.text(Array(("sha256-" + String(repeating: "a", count: 64)).utf8))
    XCTAssertNoThrow(try KnowledgeImage(verifying: resigned(data, "sequence", .unsigned(1 << 53 - 1))))
    XCTAssertNoThrow(try KnowledgeImage(verifying: resigned(data, "parents", .array([parent]))))
    let rejected: [(String, CBOR)] = [
      ("sequence", .unsigned(1 << 53)),
      ("sequence", .unsigned(0)),
      ("version", .unsigned(2)),
      ("actor", .text([])),
      ("parents", .array([parent, parent])),
      ("policyRoot", .text(Array("sha256-00".utf8))),
      ("objectRoot", parent),
      ("eventRoot", parent),
      ("objectSegmentDigest", parent),
    ]
    for (field, value) in rejected {
      XCTAssertThrowsError(try KnowledgeImage(verifying: resigned(data, field, value)), "\(field) \(value)")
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

  private func digest(_ domain: String, _ payload: [UInt8]) -> [UInt8] {
    Array(SHA256.hash(data: Array("knolo:\(domain):v1\0".utf8) + payload))
  }

  private func little(_ value: Int) -> [UInt8] {
    (0..<8).map { UInt8(truncatingIfNeeded: value >> ($0 * 8)) }
  }

  private func segment(kind: UInt8, payload: [UInt8]) -> [UInt8] {
    Array("KSEG".utf8) + [kind, 1, 0, 0] + little(payload.count) + digest("segment", payload) + payload
  }

  /// Replaces one commit field and recomputes the segment, commit, state and superblock digests.
  /// The fixture stores its commit segment last.
  private func resigned(_ data: [UInt8], _ field: String, _ value: CBOR) throws -> [UInt8] {
    let offset = (0..<8).reduce(0) { $0 | Int(data[32 + $1]) << ($1 * 8) }
    guard case .map(let entries) = try CBOR.decode(data[(offset + 48)...]) else {
      throw KnoloError("fixture commit is not a map")
    }
    let payload = CBOR.map(
      entries.map { $0.key == Array(field.utf8) ? .init(key: $0.key, value: value) : $0 }
    ).encoded()
    let commit = segment(kind: 3, payload: payload)
    let commitDigest = digest("commit", payload)
    let block = Array("KNLOSB1\0".utf8) + little(1) + little(offset) + little(commit.count)
      + commitDigest + digest("state", commitDigest)
    return data[..<16] + block + digest("superblock", block) + data[144..<offset] + commit
  }
}
