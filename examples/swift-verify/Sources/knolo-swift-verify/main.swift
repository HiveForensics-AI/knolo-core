import Foundation
import KnoloVerify

func fail(_ message: String, code: Int32) -> Never {
  FileHandle.standardError.write(Data("\(message)\n".utf8))
  exit(code)
}

let usage = "usage: knolo-swift-verify <image> [--state-root sha256-<hex> [--sha256 <hex>]]"
var arguments = Array(CommandLine.arguments.dropFirst())
var pins: [String: String] = [:]
while arguments.count >= 3, ["--state-root", "--sha256"].contains(arguments[arguments.count - 2]) {
  let value = arguments.removeLast()
  guard pins.updateValue(value, forKey: arguments.removeLast()) == nil else { fail(usage, code: 2) }
}
guard arguments.count == 1, !arguments[0].hasPrefix("--"),
  pins["--sha256"] == nil || pins["--state-root"] != nil
else { fail(usage, code: 2) }

do {
  let data = try Data(contentsOf: URL(fileURLWithPath: arguments[0]))
  let image: KnowledgeImage
  if let stateRoot = pins["--state-root"] {
    image = try KnowledgeImage(verifying: data, stateRoot: stateRoot, sha256: pins["--sha256"])
  } else {
    image = try KnowledgeImage(verifying: data)
  }
  print("valid")
  print("stateRoot \(image.stateRoot)")
  print("commitDigest \(image.commitDigest)")
  print("superblock \(image.activeSuperblock)")
  print("objects \(image.objects.count)")
  print("events \(image.eventCount)")
} catch {
  fail("invalid: \(error)", code: 1)
}
