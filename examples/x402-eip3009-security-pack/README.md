# x402 & EIP-3009 Agent Settlement Security Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents
building or auditing HTTP `402 Payment Required` (`x402`) pay-per-call APIs
and EVM `EIP-3009` gasless stablecoin settlement flows. It covers the five
highest-impact failure modes in autonomous agent payment pipelines:
front-running of `transferWithAuthorization` versus payee-bound
`receiveWithAuthorization`, EIP-712 domain separator and chain/proxy drift,
random 32-byte nonce replay and `validAfter` / `validBefore` clock windows,
facilitator settlement finality and reorg thresholds before fulfilling paid
requests, and strict decimal / token-contract allowlisting.

All skills were authored from scratch under Apache-2.0 with zero private data,
zero credentials, and zero external service dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `3a012d871a50ef467b3fc74efd416a5dc3a5a26d47f733bfa01a121b40d3778d`        |
| State   | `sha256-9eff2fe27f4d1b8cc19fff94e78fa805224c8f4b2c2f201d016e4c9b7fb7536c` |
| Bytes   | 29,792                                                                    |
| Chunks  | 25                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                                        | What it covers                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `client-spend-caps-and-payto-pinning`        | Explicit `(chainId, asset, decimals)` allowlists, rolling spend caps, and `payTo` origin pinning     |
| `eip3009-domain-and-nonce-safety`            | `receiveWithAuthorization` payee binding, EIP-712 contract domain reads, and random `bytes32` nonces |
| `erc20-receipt-and-facilitator-verification` | `receipt.status === "0x1"` and token `log.address` checks, ABI topic decoding, facilitator events    |
| `replay-and-double-spend-idempotency`        | Atomic `(chainId, txHash)` reservation, request-digest idempotent retries, L2 finality floors        |
| `x402-challenge-header-canonicalization`     | `PAYMENT-REQUIRED` header/body parity, `x402Version` integer typing, CAIP-2 and `BigInt` amounts     |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/x402-eip3009-security-pack/build.mjs
node examples/x402-eip3009-security-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5` directly and over `@knolo/mcp`
stdio, executes `FROM chunk SEARCH "receiveWithAuthorization" LIMIT 5`, exports
a redacted `knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and verifies that a tampered
bundle exits non-zero.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/x402-eip3009-security-pack/verification/search.receipt.json \
  --pack examples/x402-eip3009-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3009a1b2c3d4e5f60718293a",
  "byteSha256": "3a012d871a50ef467b3fc74efd416a5dc3a5a26d47f733bfa01a121b40d3778d",
  "stateRoot": "sha256-9eff2fe27f4d1b8cc19fff94e78fa805224c8f4b2c2f201d016e4c9b7fb7536c",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/x402-eip3009-security-pack/verification/search.receipt.json \
  --pack examples/x402-eip3009-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-706af0916526e6ad50c1996db9e93b2942958ef11391ae8d101d6491eb17f49f",
  "pack": {
    "byteSha256": "3a012d871a50ef467b3fc74efd416a5dc3a5a26d47f733bfa01a121b40d3778d",
    "stateRoot": "sha256-9eff2fe27f4d1b8cc19fff94e78fa805224c8f4b2c2f201d016e4c9b7fb7536c"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
