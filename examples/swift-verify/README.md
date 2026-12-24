# Verify a V5 Knowledge Image from Swift

A small Swift package that checks a `.knolo` V5 Knowledge Image on iOS or macOS
without Node or Python. Use it when an app or agent host receives a pack and has
to confirm that it is intact, and matches a pinned `stateRoot`, before reading it.

It has no third-party dependencies (CryptoKit only).

```bash
cd examples/swift-verify
base64 -d < ../../conformance/v5/knowledge-image-v5.fixture.base64 > fixture.knolo
swift run knolo-swift-verify fixture.knolo \
  --state-root sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694
```

```
valid
stateRoot sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694
commitDigest sha256-7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177
superblock A
objects 1
events 1
```

As a library:

```swift
import KnoloVerify

let image = try KnowledgeImage(verifying: data)
guard image.stateRoot == pinnedStateRoot else { throw PinMismatch() }
```

## What is checked

Header and superblocks, canonical CBOR, segment digests, the commit, object and
event identities, the object and event roots, and the state root.

`swift test` runs against the shared fixtures in `conformance/v5`, rejects every
truncation, and rejects a flipped bit anywhere after the superblocks.

## Limits

- V5 images only. VQF-1 compressed segments are rejected, not decoded.
- Verification only: no queries, receipts, signatures or policy evaluation.
- Apple platforms only (CryptoKit).
