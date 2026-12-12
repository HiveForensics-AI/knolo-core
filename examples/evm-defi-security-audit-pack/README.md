# EVM DeFi Security Audit Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents
auditing Solidity and EVM DeFi smart contracts. It covers five high-impact
vulnerability classes: cross-chain bridge replay and refund state leaks,
ERC-4626 vault first-depositor share inflation, cross-function and read-only
reentrancy, EIP-712 / ECDSA `ecrecover` signature malleability, and
fee-on-transfer / decimal precision accounting traps.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `4d739f3e0053c5b12d22e5f70dbde4be4118759a1d02e557152a8dcdfdef4a3a`        |
| State   | `sha256-353cb77718413a75c250714afeddfb5bd9a66df569901de40d0d19d7f76c6dde` |
| Bytes   | 22,955                                                                    |
| Chunks  | 20                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                           | What it covers                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------- |
| `cross-chain-bridge-replay`     | Refund paths bypassing allowlists, chain/contract binding, retired key collisions |
| `erc4626-vault-inflation`       | First-depositor share inflation, rounding directions, `totalAssets()` vs spot     |
| `reentrancy-and-read-only`      | Stale view prices during callbacks, cross-function guard gaps, token hook CEI     |
| `eip712-signature-malleability` | `ecrecover` `address(0)` traps, `s` malleability, dynamic `DOMAIN_SEPARATOR()`    |
| `precision-and-fee-accounting`  | Fee-on-transfer balance deltas, decimal normalization, dust truncation            |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/evm-defi-security-audit-pack/build.mjs
node examples/evm-defi-security-audit-pack/verify.mjs
```

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/evm-defi-security-audit-pack/verification/search.receipt.json \
  --pack examples/evm-defi-security-audit-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_def1001a2b3c4d5e6f708192",
  "byteSha256": "4d739f3e0053c5b12d22e5f70dbde4be4118759a1d02e557152a8dcdfdef4a3a",
  "stateRoot": "sha256-353cb77718413a75c250714afeddfb5bd9a66df569901de40d0d19d7f76c6dde",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/evm-defi-security-audit-pack/verification/search.receipt.json \
  --pack examples/evm-defi-security-audit-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-70b7516d6723f5e8e02dabfc278cf0581c75fe729a644e25071b438286ce1a5a",
  "pack": {
    "byteSha256": "4d739f3e0053c5b12d22e5f70dbde4be4118759a1d02e557152a8dcdfdef4a3a",
    "stateRoot": "sha256-353cb77718413a75c250714afeddfb5bd9a66df569901de40d0d19d7f76c6dde"
  }
}
```

A receipt is an integrity check; it verifies the bundle bytes and pack pin,
not that a claim is true.

---

## License

Apache-2.0
