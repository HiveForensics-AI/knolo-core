/// The subset of CBOR that a V5 Knowledge Image uses. Text stays as UTF-8 bytes
/// because `String` equality would merge canonically equivalent map keys.
indirect enum CBOR: Equatable {
  case unsigned(UInt64)
  case negative(UInt64)
  case bytes([UInt8])
  case text([UInt8])
  case array([CBOR])
  case map([Entry])
  case simple(UInt8)

  struct Entry: Equatable {
    let key: [UInt8]
    let value: CBOR
  }

  static let maxDepth = 32

  /// Decodes canonical CBOR only: shortest lengths, sorted unique text keys, no trailing bytes.
  static func decode(_ data: ArraySlice<UInt8>) throws -> CBOR {
    var reader = Reader(data: data)
    let value = try reader.read(depth: 1)
    guard reader.data.isEmpty else { throw KnoloError("trailing bytes in CBOR payload") }
    return value
  }

  func encoded() -> [UInt8] {
    var out: [UInt8] = []
    append(to: &out)
    return out
  }

  private func append(to out: inout [UInt8]) {
    func head(_ major: UInt8, _ argument: UInt64) {
      let prefix = major << 5
      let width: Int
      switch argument {
      case 0..<24: out.append(prefix | UInt8(argument)); return
      case 24...0xff: out.append(prefix | 24); width = 1
      case 0x100...0xffff: out.append(prefix | 25); width = 2
      case 0x1_0000...0xffff_ffff: out.append(prefix | 26); width = 4
      default: out.append(prefix | 27); width = 8
      }
      for shift in stride(from: (width - 1) * 8, through: 0, by: -8) {
        out.append(UInt8(truncatingIfNeeded: argument >> UInt64(shift)))
      }
    }
    switch self {
    case .unsigned(let value): head(0, value)
    case .negative(let value): head(1, value)
    case .bytes(let value): head(2, UInt64(value.count)); out += value
    case .text(let value): head(3, UInt64(value.count)); out += value
    case .array(let items):
      head(4, UInt64(items.count))
      for item in items { item.append(to: &out) }
    case .map(let entries):
      head(5, UInt64(entries.count))
      for entry in entries {
        CBOR.text(entry.key).append(to: &out)
        entry.value.append(to: &out)
      }
    case .simple(let value): out.append(0xe0 | value)
    }
  }

  private struct Reader {
    var data: ArraySlice<UInt8>

    mutating func take(_ count: UInt64) throws -> ArraySlice<UInt8> {
      guard count <= UInt64(data.count) else { throw KnoloError("truncated CBOR value") }
      let head = data.prefix(Int(count))
      data = data.dropFirst(Int(count))
      return head
    }

    mutating func argument(_ additional: UInt8) throws -> UInt64 {
      if additional < 24 { return UInt64(additional) }
      guard additional <= 27 else { throw KnoloError("indefinite or reserved CBOR length") }
      let width = 1 << Int(additional - 24)
      let value = try take(UInt64(width)).reduce(UInt64(0)) { $0 << 8 | UInt64($1) }
      let minimum: UInt64 = [24, 0x100, 0x1_0000, 0x1_0000_0000][Int(additional - 24)]
      guard value >= minimum else { throw KnoloError("non-canonical CBOR length") }
      return value
    }

    mutating func text(_ length: UInt64) throws -> [UInt8] {
      let raw = Array(try take(length))
      guard Array(String(decoding: raw, as: UTF8.self).utf8) == raw else {
        throw KnoloError("CBOR text is not UTF-8")
      }
      return raw
    }

    mutating func read(depth: Int) throws -> CBOR {
      let initial = try take(1).first!
      let major = initial >> 5
      let additional = initial & 31
      if (major == 4 || major == 5) && depth > CBOR.maxDepth {
        throw KnoloError("CBOR nesting exceeds the limit")
      }
      switch major {
      case 0: return .unsigned(try argument(additional))
      case 1: return .negative(try argument(additional))
      case 2: return .bytes(Array(try take(argument(additional))))
      case 3: return .text(try text(argument(additional)))
      case 4:
        let count = try argument(additional)
        guard count <= UInt64(data.count) else { throw KnoloError("truncated CBOR array") }
        var items: [CBOR] = []
        for _ in 0..<count { items.append(try read(depth: depth + 1)) }
        return .array(items)
      case 5:
        let count = try argument(additional)
        guard count <= UInt64(data.count) else { throw KnoloError("truncated CBOR map") }
        var entries: [Entry] = []
        for _ in 0..<count {
          guard case .text(let key) = try read(depth: depth + 1) else {
            throw KnoloError("CBOR map keys must be text")
          }
          if let last = entries.last, !last.key.lexicographicallyPrecedes(key) {
            throw KnoloError("CBOR map keys must be sorted and unique")
          }
          entries.append(Entry(key: key, value: try read(depth: depth + 1)))
        }
        return .map(entries)
      case 7 where (20...22).contains(additional): return .simple(additional)
      default: throw KnoloError("unsupported CBOR value")
      }
    }
  }
}
