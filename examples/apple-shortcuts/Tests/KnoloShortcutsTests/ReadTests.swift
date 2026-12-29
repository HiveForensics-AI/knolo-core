import AppIntents
import CryptoKit
import Foundation
import Testing

@testable import KnoloShortcuts

private func action(_ pack: String = "windows-node-ci-pack", at position: Int = 1) throws -> ReadKnoloPassage
{
    var root = URL(fileURLWithPath: #filePath)
    for _ in 0..<4 { root.deleteLastPathComponent() }
    func file(_ name: String) throws -> IntentFile {
        let url = root.appending(path: pack + "/verification/" + name)
        return IntentFile(data: try Data(contentsOf: url), filename: name)
    }
    let intent = ReadKnoloPassage()
    intent.citation = try file("search.cite.json")
    intent.receipt = try file("search.receipt.json")
    intent.image = try file("skills.v5")
    intent.position = position
    return intent
}

@Test func realReceipt() async throws {
    let intent = try action(at: 2)
    let result = try await intent.perform()
    let text = try #require(result.value)
    #expect(text.utf8.count == 313)
    #expect(text.hasPrefix("source: skills/windows-line-endings/SKILL.md\nlocator: lines 6-11\n"))
}

@Test func differentPack() async throws {
    let intent = try action("eu-ai-act-engineering-readiness-pack")
    let result = try await intent.perform()
    #expect(result.value?.hasPrefix("source: skills/delivery-readiness/SKILL.md\n") == true)
}

@Test func nonzeroByteOffset() async throws {
    let intent = try action("apple-shortcuts/Tests/Generated/span")
    let result = try await intent.perform()
    #expect(result.value == "雨 ☕")
}

@Test(arguments: [
    ("partial", PassageError.encoding), ("empty", .position),
    ("query-only", .reader), ("other", .reader),
])
func validReceiptButNoPassage(name: String, reason: PassageError) async throws {
    let intent = try action("apple-shortcuts/Tests/Generated/" + name)
    await #expect(throws: reason) { _ = try await intent.perform() }
}

@Test(arguments: [0, -1, 4])
func invalidNumber(index: Int) async throws {
    let intent = try action(at: index)
    await #expect(throws: PassageError.position) { _ = try await intent.perform() }
}

@Test func swappedPack() async throws {
    let intent = try action()
    intent.image = try action("eu-ai-act-engineering-readiness-pack").image
    await #expect(throws: PassageError.invalid) { _ = try await intent.perform() }
}

@Test func swappedValidPair() async throws {
    let intent = try action()
    intent.citation = try action("eu-ai-act-engineering-readiness-pack").citation
    await #expect(throws: PassageError.citation) { _ = try await intent.perform() }
}

@Test func trailingSpaceChangesReceiptDigest() async throws {
    let intent = try action()
    intent.receipt = IntentFile(data: intent.receipt.data + Data([32]), filename: "receipt.json")
    await #expect(throws: PassageError.citation) { _ = try await intent.perform() }
}

@Test func badReplayEvenWithMatchingDigest() async throws {
    let intent = try action()
    var bundle = try #require(JSONSerialization.jsonObject(with: intent.receipt.data) as? [String: Any])
    var receipt = try #require(bundle["receipt"] as? [String: Any])
    receipt["returned"] = [["objectId": "unknown", "start": 0, "end": 100]]
    bundle["receipt"] = receipt
    let data = try JSONSerialization.data(withJSONObject: bundle)
    var pin = try #require(JSONSerialization.jsonObject(with: intent.citation.data) as? [String: Any])
    pin["bundleSha256"] = "sha256-" + SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    intent.citation = IntentFile(data: try JSONSerialization.data(withJSONObject: pin), filename: "cite.json")
    intent.receipt = IntentFile(data: data, filename: "receipt.json")
    await #expect(throws: PassageError.invalid) { _ = try await intent.perform() }
}

@Test func tooLarge() async throws {
    let intent = try action()
    intent.citation = IntentFile(data: Data(count: 16_385), filename: "cite.json")
    await #expect(throws: PassageError.size) { _ = try await intent.perform() }
}

@Test(arguments: ["stateRoot", "byteSha256", "reference", "unexpected"])
func badPackPin(field: String) async throws {
    let intent = try action()
    var pin = try #require(JSONSerialization.jsonObject(with: intent.citation.data) as? [String: Any])
    var pack = try #require(pin["pack"] as? [String: Any])
    pack[field] = "some/other@v2"
    pin["pack"] = pack
    intent.citation = IntentFile(data: try JSONSerialization.data(withJSONObject: pin), filename: "cite.json")
    await #expect(throws: PassageError.citation) { _ = try await intent.perform() }
}

@Test func malformedInput() async throws {
    let intent = try action()
    intent.receipt = IntentFile(data: Data([0xff, 0xfe]), filename: "receipt.json")
    await #expect(throws: PassageError.invalid) { _ = try await intent.perform() }
}
