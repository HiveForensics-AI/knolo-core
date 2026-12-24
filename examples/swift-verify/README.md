# Verify a V5 Knowledge Image from Swift

A small Swift package that checks a `.knolo` V5 Knowledge Image on iOS or macOS
without Node or Python. Use it when an app or agent host receives a pack and has
to confirm that it is intact, and matches a pinned `stateRoot`, before reading it.

It has no third-party dependencies (CryptoKit only). From the repository root,
check a pack that is already in the tree against the pins in its `pins.json`:

```bash
swift run --package-path examples/swift-verify knolo-swift-verify \
  examples/solana-token-2022-security-pack/verification/skills.v5 \
  --state-root sha256-2534f425449bea257770f444dee7302e0da0c372ac3d6c903540d31dd85413dd \
  --sha256 e92de55a2f7432d2462617e2036e194195d4437a115e909c1b458f8f38103567
```

```
valid
stateRoot sha256-2534f425449bea257770f444dee7302e0da0c372ac3d6c903540d31dd85413dd
commitDigest sha256-19ddff13dee47b0c6b036e4e22939578b4b5d070362548ae31c7fbf722dc055f
superblock A
objects 15
events 15
```

The exit code is 0 for a valid image that matches, 1 for an invalid image or a
wrong pin, and 2 for wrong arguments.

As a library:

```swift
import KnoloVerify

let image = try KnowledgeImage(verifying: data, stateRoot: pinnedStateRoot)
for object in image.objects where object.kind == "chunk" {
  print(object.id, String(decoding: object.bytes, as: UTF8.self))
}
```

`stateRoot` pins the committed knowledge. Add `sha256:` to pin the exact file
too: the same state can be stored in different bytes, for example with an extra
optional segment. `KnowledgeImage(verifying: data)` without a pin only shows that
the image is internally consistent, not that it is the one you expect.

## What is checked

Header and superblocks, canonical CBOR, segment digests, the commit, object and
event identities, the object and event roots, and the state root.

## Tests

```bash
swift test --package-path examples/swift-verify
```

The tests use the shared fixtures in `conformance/v5` and three packs from
`examples/`. They also reject every truncation, a flipped bit anywhere after the
superblocks, and malformed commits whose digests were all recomputed.

`compare.mjs` gives the same images to this verifier and to
`mountKnowledgeImageV5` from `@knolo/core`, and fails if they disagree on
validity, state root, commit digest, active superblock or counts. It covers the
fixtures, four packs, one flipped bit in every byte of the minimal fixture, and
rebuilt images that break one format rule each:

```bash
npm ci
npm run build --workspace @knolo/core
swift build -c release --package-path examples/swift-verify
node examples/swift-verify/compare.mjs
```

## Limits

- V5 images only. VQF-1 compressed segments (`knolo` writes them only on
  request) are rejected, not decoded.
- Verification only: no queries, receipts, signatures or policy evaluation.
- Apple platforms only (CryptoKit).
