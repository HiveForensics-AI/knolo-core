import Foundation
import KnoloVerify

let arguments = Array(CommandLine.arguments.dropFirst())
guard arguments.count == 1 || (arguments.count == 3 && arguments[1] == "--state-root") else {
  FileHandle.standardError.write(Data("usage: knolo-swift-verify <image.knolo> [--state-root sha256-...]\n".utf8))
  exit(2)
}
do {
  let image = try KnowledgeImage(verifying: Data(contentsOf: URL(fileURLWithPath: arguments[0])))
  if arguments.count == 3 && arguments[2] != image.stateRoot {
    FileHandle.standardError.write(Data("state root mismatch: image has \(image.stateRoot)\n".utf8))
    exit(1)
  }
  print("valid")
  print("stateRoot \(image.stateRoot)")
  print("commitDigest \(image.commitDigest)")
  print("superblock \(image.activeSuperblock)")
  print("objects \(image.objects.count)")
  print("events \(image.eventCount)")
} catch {
  FileHandle.standardError.write(Data("invalid: \(error)\n".utf8))
  exit(1)
}
