# Crypto Known-Answer Vectors Pack

An original Apache-2.0 Knowledge Pack of published cryptographic known-answer vectors with a local offline oracle. Six skills hold the single-block AES tests from FIPS 197 Appendix C, the HKDF-SHA-256 tests from RFC 5869 Appendix A, the HMAC-SHA-2 tests from RFC 4231, the PBKDF2-HMAC-SHA-1 tests from RFC 6070, the digest examples from FIPS 180-4 and FIPS 202, and the ChaCha20-Poly1305 AEAD test from RFC 8439 section 2.8.2.

Every one of the 38 vectors is recomputed from its input by `oracle.mjs` with Node's built-in OpenSSL bindings, and the pack build refuses to emit an image whose vectors disagree with the official published values. No secrets, private data, hosted vector database, model calls, or remote query service are used. The build, the oracle, and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `829cb5caa917d71866d1e5c27924c71202dc78dbdddd09929c3519037b9e8143`
- `stateRoot`: `sha256-7d8d07677b920b4fa3d1bb5f21333f0588b29957badedcaf151d93385a324a97`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these two values from `pins.json`; `verify.mjs` checks that README and image pins agree.

## Rebuild, verify, and run the oracle

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/crypto-known-answer-vectors-pack/build.mjs
node examples/crypto-known-answer-vectors-pack/oracle.mjs
node examples/crypto-known-answer-vectors-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report. `oracle.mjs` reads every vector from the committed image bytes and recomputes it with `node:crypto`, failing on any mismatch. The verification script runs the oracle first, then starts the real local `@knolo/mcp` stdio server with the pinned image, runs `knolo_search`, exports the server-written audit receipt with `knolo receipt export --config`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that changing the bundle's image digest is rejected as an integrity mismatch. Fresh receipt and report files are written only under an OS temporary directory, so CI does not rewrite the checkout. The fixed `verification/search.*` files are a sample receipt and reports from one successful run; the verifier does not update them. A receipt proves integrity/replay against the pin, not the correctness of any algorithm implementation.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/crypto-known-answer-vectors-pack/verification/search.receipt.json \
  --pack examples/crypto-known-answer-vectors-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/crypto-known-answer-vectors-pack/verification/search.receipt.json \
  --pack examples/crypto-known-answer-vectors-pack/verification/skills.v5
```

## Sources and license

Vectors are published test values from NIST FIPS 197 (Appendix C), FIPS 180-4, and FIPS 202, and from RFC 4231, RFC 5869 (Appendix A), RFC 6070 (section 2), and RFC 8439 (section 2.8.2). Each vector's `source` field names the document and section it came from. The RFC texts are BSD-licensed code components of the IETF; the NIST publications are works of the United States government within the US. This pack is licensed Apache-2.0 as an original collection and does not relicense the source materials. Source URLs are in each skill.

## Contribution disclosure

Prepared with AI assistance. Before submission, the human contributor must review the content, confirm the license and source rights, and approve publication under Apache-2.0. See `NOTICE.md` for source and endorsement boundaries.
