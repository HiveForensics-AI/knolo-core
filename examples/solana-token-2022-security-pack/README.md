# Solana Token-2022 Security Audit Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents
auditing or integrating Solana SPL Token-2022 mints and token accounts. It
covers the five highest-impact Token-2022 extension hazards: fee-on-transfer
balance accounting (`TransferFeeConfig`), external CPI reentrancy and compute
exhaustion (`TransferHook`), mint-level custody overrides
(`PermanentDelegate`, `DefaultAccountState::Frozen`, `NonTransferable`,
`MintCloseAuthority`), TLV account binary layout and `CpiGuard`, and UI-only
balance scaling (`InterestBearingConfig`, `ScaledUiAmount`, `MetadataPointer`).

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `e92de55a2f7432d2462617e2036e194195d4437a115e909c1b458f8f38103567`        |
| State   | `sha256-2534f425449bea257770f444dee7302e0da0c372ac3d6c903540d31dd85413dd` |
| Bytes   | 19,635                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Install from Hub

The published Hub pack is `hiveforensicsai/solana-token-2022-security@1.0.0`.
The published sha256 is
`e92de55a2f7432d2462617e2036e194195d4437a115e909c1b458f8f38103567`.

```bash
knolo add hiveforensicsai/solana-token-2022-security@1.0.0
```

## Contents

| Skill                           | What it covers                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `transfer-fee-accounting`       | `TransferFeeConfig` withheld fees, pre/post balance delta checks, epoch schedules  |
| `transfer-hook-cpi`             | `TransferHook` CPI reentrancy, `ExtraAccountMetaList`, mutable hook authorities    |
| `permanent-delegate-and-freeze` | `PermanentDelegate` vault drain risk, `DefaultAccountState::Frozen`, mint closure  |
| `confidential-and-tlv-layout`   | Offset `165` `AccountType` + TLV header parsing, `CpiGuard`, confidential balances |
| `interest-and-metadata-checks`  | `InterestBearingConfig` / `ScaledUiAmount` raw-vs-UI pricing, `MetadataPointer`    |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/solana-token-2022-security-pack/build.mjs
node examples/solana-token-2022-security-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes
`FROM chunk SEARCH "PermanentDelegate" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/solana-token-2022-security-pack/verification/search.receipt.json \
  --pack examples/solana-token-2022-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2022a1b2c3d4e5f60718293a",
  "byteSha256": "e92de55a2f7432d2462617e2036e194195d4437a115e909c1b458f8f38103567",
  "stateRoot": "sha256-2534f425449bea257770f444dee7302e0da0c372ac3d6c903540d31dd85413dd",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/solana-token-2022-security-pack/verification/search.receipt.json \
  --pack examples/solana-token-2022-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-94747b46ddfd96af7c6b2f22b2dd00691caa3e5780dd83f14285764bdd8047aa",
  "pack": {
    "byteSha256": "e92de55a2f7432d2462617e2036e194195d4437a115e909c1b458f8f38103567",
    "stateRoot": "sha256-2534f425449bea257770f444dee7302e0da0c372ac3d6c903540d31dd85413dd"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
