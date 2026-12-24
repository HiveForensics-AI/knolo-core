import CryptoKit

public struct KnoloError: Error, CustomStringConvertible, Equatable {
  public let description: String
  init(_ description: String) { self.description = description }
}

/// A verified, read-only view of a V5 Knowledge Image.
public struct KnowledgeImage {
  public struct Object {
    public let id: String
    public let kind: String
    public let bytes: [UInt8]
  }

  public let stateRoot: String
  public let commitDigest: String
  /// The superblock slot, "A" or "B", that points at the verified commit.
  public let activeSuperblock: String
  public let objects: [Object]
  public let eventCount: Int

  private static let headerSize = 16
  private static let superblockSize = 128
  private static let segmentHeaderSize = 48
  private static let dataStart = 16 + 2 * 128
  private static let maxSegments = 1024
  private static let maxSegmentSize: UInt64 = 512 * 1024 * 1024

  private struct Segment {
    let kind: UInt8
    let offset: Int
    let length: Int
    let digest: String
    let payload: ArraySlice<UInt8>
  }

  /// Verifies `source` and requires it to be the image named by the pins, as written in a
  /// pack's `pins.json` or receipt bundle. `sha256` pins the exact file bytes and
  /// may be given with or without the `sha256-` prefix.
  public init<Bytes: Sequence>(
    verifying source: Bytes, stateRoot pinnedStateRoot: String, sha256 pinnedBytes: String? = nil
  ) throws where Bytes.Element == UInt8 {
    let data = Array(source)
    if let pinnedBytes {
      let expected = pinnedBytes.hasPrefix("sha256-") ? pinnedBytes : "sha256-" + pinnedBytes
      let actual = Self.hex(SHA256.hash(data: data))
      guard actual == expected else { throw KnoloError("sha256 mismatch: file has \(actual)") }
    }
    try self.init(verifying: data)
    guard stateRoot == pinnedStateRoot else {
      throw KnoloError("state root mismatch: image has \(stateRoot)")
    }
  }

  /// Parses `data` and checks every digest. Throws on the first mismatch.
  ///
  /// VQF-1 compressed segments are not supported and are rejected.
  public init<Bytes: Sequence>(verifying source: Bytes) throws where Bytes.Element == UInt8 {
    let data = Array(source)
    guard data.count >= Self.dataStart else { throw KnoloError("image is truncated") }
    guard data.starts(with: Array("KNLOV5\u{0}\u{0}".utf8)) else { throw KnoloError("invalid image magic") }
    guard Self.integer(data, 8, 2) == 5, Self.integer(data, 12, 2) == Self.superblockSize else {
      throw KnoloError("unsupported image header")
    }

    let segments = try Self.segments(in: data)
    func required(_ kind: UInt8) throws -> Segment {
      guard let segment = segments.first(where: { $0.kind == kind }) else {
        throw KnoloError("missing required segment \(kind)")
      }
      return segment
    }
    let objectSegment = try required(1)
    let eventSegment = try required(2)
    let commitSegment = try required(3)

    commitDigest = Self.digest("commit", commitSegment.payload)
    stateRoot = Self.digest("state", try Self.raw(commitDigest))

    var active: (slot: String, generation: UInt64)?
    for (index, slot) in ["A", "B"].enumerated() {
      let start = Self.headerSize + index * Self.superblockSize
      let block = data[start..<start + Self.superblockSize]
      guard block.starts(with: Array("KNLOSB1\u{0}".utf8)),
        Self.digest("superblock", block.prefix(96)) == Self.hex(block.dropFirst(96).prefix(32)),
        Self.integer(data, start + 16, 8) == UInt64(commitSegment.offset),
        Self.integer(data, start + 24, 8) == UInt64(commitSegment.length),
        Self.hex(block.dropFirst(32).prefix(32)) == commitDigest,
        Self.hex(block.dropFirst(64).prefix(32)) == stateRoot
      else { continue }
      let generation = Self.integer(data, start + 8, 8)
      if active == nil || generation > active!.generation { active = (slot, generation) }
    }
    guard let active else { throw KnoloError("no superblock points to a valid commit") }
    activeSuperblock = active.slot

    let commit = try Fields(CBOR.decode(commitSegment.payload))
    guard try commit.unsigned("version") == 1, try commit.unsigned("sequence") >= 1,
      try !commit.text("actor").isEmpty
    else { throw KnoloError("malformed commit") }
    for name in ["transactionRoot", "schemaRoot", "policyRoot", "runtimeContract"] {
      _ = try commit.digest(name)
    }
    let parents = try commit.digests("parents")
    guard Set(parents).count == parents.count else { throw KnoloError("duplicate commit parent") }
    for entry in try commit.entries("views") { _ = try Fields.digest(entry.value) }
    guard try commit.digest("objectSegmentDigest") == objectSegment.digest,
      try commit.digest("eventSegmentDigest") == eventSegment.digest
    else { throw KnoloError("commit segment digest mismatch") }

    var objects: [Object] = []
    var objectIds: [CBOR] = []
    for value in try Self.list(objectSegment) {
      let object = try Fields(value)
      let id = try object.digest("id")
      let kind = try object.text("kind")
      let bytes = try object.bytes("bytes")
      let identity = CBOR.map([
        .init(key: Array("bytes".utf8), value: .bytes(bytes)),
        .init(key: Array("kind".utf8), value: .text(kind)),
        .init(key: Array("meta".utf8), value: .map(try object.entries("meta"))),
      ])
      guard Self.digest("object", identity.encoded()[...]) == id else {
        throw KnoloError("object identity mismatch")
      }
      objects.append(Object(id: id, kind: String(decoding: kind, as: UTF8.self), bytes: bytes))
      objectIds.append(.text(Array(id.utf8)))
    }
    self.objects = objects

    var eventIds: [CBOR] = []
    let eventFields = [
      "kind", "actor", "target", "parents", "payload", "version", "provenance", "actorCounter",
      "transactionId",
    ]
    for value in try Self.list(eventSegment) {
      let event = try Fields(value)
      let id = try event.digest("id")
      guard try event.unsigned("version") == 1, try !event.text("actor").isEmpty,
        try event.unsigned("actorCounter") >= 1
      else { throw KnoloError("malformed event") }
      _ = try (event.text("kind"), event.entries("provenance"), event.digests("parents"))
      _ = try (event.digest("transactionId"), event.digest("target"), event.digest("payload"))
      let identity = CBOR.map(
        try eventFields.map { .init(key: Array($0.utf8), value: try event.value($0)) }
          .sorted { $0.key.lexicographicallyPrecedes($1.key) })
      guard Self.digest("event", identity.encoded()[...]) == id else {
        throw KnoloError("event identity mismatch")
      }
      eventIds.append(.text(Array(id.utf8)))
    }
    eventCount = eventIds.count

    guard try commit.digest("objectRoot") == Self.digest("object-root", CBOR.array(objectIds).encoded()[...])
    else { throw KnoloError("object root mismatch") }
    guard try commit.digest("eventRoot") == Self.digest("event-root", CBOR.array(eventIds).encoded()[...])
    else { throw KnoloError("event root mismatch") }
  }

  private static func segments(in data: [UInt8]) throws -> [Segment] {
    var segments: [Segment] = []
    var offset = dataStart
    while offset < data.count {
      guard segments.count < maxSegments else { throw KnoloError("too many segments") }
      guard data.count - offset >= segmentHeaderSize,
        data[offset..<offset + 4].elementsEqual("KSEG".utf8)
      else { throw KnoloError("invalid segment header") }
      let kind = data[offset + 4]
      let schema = data[offset + 5]
      let flags = integer(data, offset + 6, 2)
      let payloadLength = integer(data, offset + 8, 8)
      guard payloadLength <= min(maxSegmentSize, UInt64(data.count - offset - segmentHeaderSize)) else {
        throw KnoloError("invalid segment length")
      }
      guard (1...3).contains(kind) || kind >= 128 else {
        throw KnoloError("unknown required segment \(kind)")
      }
      guard flags == 0 else {
        throw KnoloError("unsupported segment flags (VQF-1 compression is not supported)")
      }
      if kind <= 3 {
        guard schema == 1 else { throw KnoloError("unsupported segment schema") }
        guard !segments.contains(where: { $0.kind == kind }) else {
          throw KnoloError("duplicate required segment")
        }
      }
      let start = offset + segmentHeaderSize
      let payload = data[start..<start + Int(payloadLength)]
      let stored = hex(data[offset + 16..<offset + 48])
      guard stored == digest("segment", payload) else {
        throw KnoloError("segment digest mismatch: \(kind)")
      }
      let length = segmentHeaderSize + Int(payloadLength)
      segments.append(
        Segment(kind: kind, offset: offset, length: length, digest: stored, payload: payload))
      offset += length
    }
    return segments
  }

  private static func list(_ segment: Segment) throws -> [CBOR] {
    guard case .array(let items) = try CBOR.decode(segment.payload) else {
      throw KnoloError("segment \(segment.kind) is not an array")
    }
    return items
  }

  private static func integer(_ data: [UInt8], _ offset: Int, _ width: Int) -> UInt64 {
    data[offset..<offset + width].reversed().reduce(0) { $0 << 8 | UInt64($1) }
  }

  private static func hex<Bytes: Sequence>(_ bytes: Bytes) -> String where Bytes.Element == UInt8 {
    let digits = Array("0123456789abcdef".utf8)
    var out = Array("sha256-".utf8)
    for byte in bytes {
      out.append(digits[Int(byte >> 4)])
      out.append(digits[Int(byte & 15)])
    }
    return String(decoding: out, as: UTF8.self)
  }

  private static func digest(_ domain: String, _ payload: ArraySlice<UInt8>) -> String {
    var hash = SHA256()
    hash.update(data: Array("knolo:\(domain):v1\u{0}".utf8))
    hash.update(data: Array(payload))
    return hex(hash.finalize())
  }

  private static func raw(_ digest: String) throws -> ArraySlice<UInt8> {
    let text = Array(digest.utf8.dropFirst(7))
    return try stride(from: 0, to: text.count, by: 2).map { index in
      guard let byte = UInt8(String(decoding: text[index..<index + 2], as: UTF8.self), radix: 16)
      else { throw KnoloError("invalid digest") }
      return byte
    }[...]
  }
}

/// Typed access to a decoded CBOR map.
private struct Fields {
  let all: [CBOR.Entry]

  init(_ value: CBOR) throws {
    guard case .map(let entries) = value else { throw KnoloError("expected CBOR map") }
    all = entries
  }

  func value(_ name: String) throws -> CBOR {
    guard let entry = all.first(where: { $0.key.elementsEqual(name.utf8) }) else {
      throw KnoloError("missing field \(name)")
    }
    return entry.value
  }

  func unsigned(_ name: String) throws -> UInt64 {
    guard case .unsigned(let number) = try value(name) else { throw KnoloError("\(name) is not an unsigned integer") }
    // `@knolo/core` rejects integers that JavaScript cannot represent exactly.
    guard number <= 9_007_199_254_740_991 else { throw KnoloError("\(name) exceeds the safe integer range") }
    return number
  }

  func text(_ name: String) throws -> [UInt8] {
    guard case .text(let text) = try value(name) else { throw KnoloError("\(name) is not text") }
    return text
  }

  func bytes(_ name: String) throws -> [UInt8] {
    guard case .bytes(let bytes) = try value(name) else { throw KnoloError("\(name) is not a byte string") }
    return bytes
  }

  func entries(_ name: String) throws -> [CBOR.Entry] {
    try Fields(value(name)).all
  }

  func digest(_ name: String) throws -> String {
    try Self.digest(value(name))
  }

  func digests(_ name: String) throws -> [String] {
    guard case .array(let items) = try value(name) else { throw KnoloError("\(name) is not an array") }
    return try items.map(Self.digest)
  }

  static func digest(_ value: CBOR) throws -> String {
    guard case .text(let text) = value, text.count == 71, text.starts(with: "sha256-".utf8),
      text.dropFirst(7).allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
    else { throw KnoloError("invalid digest") }
    return String(decoding: text, as: UTF8.self)
  }
}
