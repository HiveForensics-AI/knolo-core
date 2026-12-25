# Password Storage Defense Pack

An original Apache-2.0 Knowledge Image for engineers and security reviewers
who design or audit password storage and login flows. It covers five areas:
memory-hard password hashing, verification and rehash upgrades, pepper/key
management, credential stuffing and lockout controls, and migration with
incident response.

All notes are original, contain no real credentials or private data, and have
no hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `64276906ad84834264639472bb32f6aa93191738a0525038a638af351924d9c5`        |
| State   | `sha256-b34472ea1eea1204b45d959138a442430f4e91ed7f0b355fb06114ee7e26b27f` |
| Bytes   | 25,769                                                                    |
| Chunks  | 20                                                                        |
| License | Apache-2.0                                                                |

The committed V5 image is `verification/skills.v5`, with pins and policy in
`verification/`.

## Contents

| Skill                               | What it covers                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `password-hashing-baseline`         | Argon2id/scrypt/bcrypt/PBKDF2 choice, salts, cost calibration, Unicode, breached-password checks |
| `password-verification-and-upgrade` | Constant-time compare, dummy verify, rehash on login, reset tokens, session invalidation         |
| `secret-keys-and-pepper`            | KMS pepper, key ids and rotation, log redaction, backup protection                               |
| `credential-stuffing-and-lockout`   | Rate limits, risk signals, MFA, privacy-preserving breach checks, safe lockout                   |
| `migration-and-incident-response`   | Inventory, transparent upgrades, credential rotation, forced reset sequencing                    |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
node examples/password-storage-defense-pack/build.mjs
node examples/password-storage-defense-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, queries `FROM chunk SEARCH
"hashing" LIMIT 5`, exports a redacted `knolo-receipt-bundle-v1` to
`verification/search.receipt.json`, runs `knolo receipt verify` and
`knolo receipt cite`, and asserts a tampered bundle is rejected.

## Direct CLI verification

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/password-storage-defense-pack/verification/search.receipt.json \
  --pack examples/password-storage-defense-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2026b1c2d3e4f5061728394c",
  "byteSha256": "64276906ad84834264639472bb32f6aa93191738a0525038a638af351924d9c5",
  "stateRoot": "sha256-b34472ea1eea1204b45d959138a442430f4e91ed7f0b355fb06114ee7e26b27f",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/password-storage-defense-pack/verification/search.receipt.json \
  --pack examples/password-storage-defense-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-67c4014d45dd8fc025b8adb11b124b41471ae8f31d247f8554d183cb350d4dd3",
  "pack": {
    "byteSha256": "64276906ad84834264639472bb32f6aa93191738a0525038a638af351924d9c5",
    "stateRoot": "sha256-b34472ea1eea1204b45d959138a442430f4e91ed7f0b355fb06114ee7e26b27f"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
