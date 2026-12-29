import AppIntents
import CryptoKit
import Foundation
import JavaScriptCore

public struct KnoloShortcutsPackage: AppIntentsPackage {}

public struct ReadKnoloPassage: AppIntent {
    public static var title: LocalizedStringResource { "Read Verified Knolo Passage" }
    public static var description: IntentDescription {
        "Replay a local query receipt against a pack and return one cited text span."
    }

    @Parameter(title: "Saved Citation") public var citation: IntentFile
    @Parameter(title: "Query Receipt") public var receipt: IntentFile
    @Parameter(title: "Knowledge Image") public var image: IntentFile
    @Parameter(title: "Passage", default: 1) public var position: Int

    public static var authenticationPolicy: IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }

    public static var parameterSummary: some ParameterSummary {
        Summary("Read passage \(\.$position) from \(\.$receipt) using \(\.$citation) and \(\.$image)")
    }

    public init() {}

    public func perform() async throws -> some IntentResult & ReturnsValue<String> {
        .result(value: try readPassage())
    }

    private func readPassage() throws -> String {
        guard position > 0 else { throw PassageError.position }
        let pin = citation.data
        let bundle = receipt.data
        let pack = image.data
        guard pin.count <= 16_384, bundle.count <= 1_048_576, pack.count <= 8_388_608 else {
            throw PassageError.size
        }
        guard let pinText = String(data: pin, encoding: .utf8),
            let receiptText = String(data: bundle, encoding: .utf8)
        else { throw PassageError.invalid }

        let digest = SHA256.hash(data: bundle).map { String(format: "%02x", $0) }.joined()
        guard let url = Bundle.module.url(forResource: "Passage", withExtension: "js"),
            let source = try? String(contentsOf: url, encoding: .utf8),
            let context = JSContext()
        else { throw PassageError.setup }

        let decode: @convention(block) (String, Bool) -> String? = { encoded, fatal in
            guard let data = Data(base64Encoded: encoded) else { return nil }
            return fatal ? String(data: data, encoding: .utf8) : String(decoding: data, as: UTF8.self)
        }
        context.setObject(decode, forKeyedSubscript: "decodeUTF8" as NSString)
        context.evaluateScript(source)
        guard context.exception == nil, let bridge = context.objectForKeyedSubscript("Knolo"),
            bridge.isObject
        else { throw PassageError.setup }

        // Only the built-in module is code. User files are passed as data.
        let args: [Any] = [pinText, receiptText, "sha256-" + digest, pack.base64EncodedString(), position]
        guard let result = bridge.invokeMethod("read", withArguments: args),
            context.exception == nil, result.isObject
        else { throw PassageError.invalid }

        switch result.forProperty("error")?.toString() {
        case "citation": throw PassageError.citation
        case "reader": throw PassageError.reader
        case "position": throw PassageError.position
        default: break
        }
        guard let encoded = result.forProperty("bytes"), encoded.isString,
            let bytes = Data(base64Encoded: encoded.toString())
        else { throw PassageError.invalid }
        guard let text = String(data: bytes, encoding: .utf8) else { throw PassageError.encoding }
        return text
    }
}

enum PassageError: LocalizedError {
    case setup, size, citation, invalid, reader, position, encoding

    var errorDescription: String? {
        switch self {
        case .setup: "Unable to load the bundled Knolo verifier."
        case .size: "Use a citation up to 16 KiB, a receipt up to 1 MiB and an image up to 8 MiB."
        case .citation: "The saved citation does not match this receipt and pack."
        case .invalid: "Unable to verify these files. Check the receipt and knowledge image."
        case .reader: "This action requires a query receipt and a readable chunk for box:reader."
        case .position: "Choose a nonempty returned passage, counting from 1."
        case .encoding: "The selected byte range is not complete UTF-8 text."
        }
    }
}
