# ERC-4337 Account Abstraction Security Audit Pack

An original Apache-2.0 Knowledge Image for AI coding and smart-contract security
agents auditing or integrating EVM ERC-4337 v0.7 smart accounts, `EntryPoint`,
paymasters, factories, and ERC-7579 / ERC-6900 modular execution hooks. It
covers the five highest-impact Account Abstraction vulnerability classes:
ERC-7562 validation-phase forbidden opcodes and associated storage scoping,
`PackedUserOperation` signature domain binding and `SIG_VALIDATION_FAILED` (`1`)
vs revert (`AA24`) discipline, `Paymaster` `postOp` penalty griefing and deposit
drain, `CREATE2` counterfactual factory front-running, and `IAggregator` /
modular `DELEGATECALL` storage isolation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `a46a82f3da595f6464061cbf346c5bfd7d9dafcc71de0e07d7e06d17256124ed`        |
| State   | `sha256-ab11440048737317b36b1992efe652d6955f7bc813313e78943da1b869bfc719` |
| Bytes   | 21,487                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                                 | What it covers                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `validation-phase-opcodes`            | ERC-7562 forbidden opcodes, `ValidationData` time windows (`AA22`/`AA32`), storage scoping      |
| `signature-and-nonce-malleability`    | `PackedUserOperation` chain/EntryPoint binding, `SIG_VALIDATION_FAILED` (`1`), 2D nonce replay  |
| `paymaster-gas-griefing`              | v0.7 `paymasterAndData` offsets, `postOp` inner-revert traps, 10% unused gas penalty bleed      |
| `factory-counterfactual-frontrunning` | `CREATE2` salt parameter commitment, `_disableInitializers()`, `SenderCreator` isolation        |
| `aggregator-and-delegatecall-modules` | `IAggregator` authorizer casting traps, ERC-7579/6900 `DELEGATECALL` & batch hook-bypass guards |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/erc4337-aa-security-pack/build.mjs
node examples/erc4337-aa-security-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes
`FROM chunk SEARCH "validatePaymasterUserOp" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/erc4337-aa-security-pack/verification/search.receipt.json \
  --pack examples/erc4337-aa-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_4337a1b2c3d4e5f60718293a",
  "byteSha256": "a46a82f3da595f6464061cbf346c5bfd7d9dafcc71de0e07d7e06d17256124ed",
  "stateRoot": "sha256-ab11440048737317b36b1992efe652d6955f7bc813313e78943da1b869bfc719",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/erc4337-aa-security-pack/verification/search.receipt.json \
  --pack examples/erc4337-aa-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-48b2f06f9405ba7e0ecc529fb8bba9efcbdd222969ff14c2936d94971ecc87e7",
  "pack": {
    "byteSha256": "a46a82f3da595f6464061cbf346c5bfd7d9dafcc71de0e07d7e06d17256124ed",
    "stateRoot": "sha256-ab11440048737317b36b1992efe652d6955f7bc813313e78943da1b869bfc719"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
