# Kerberos v5 Keytabs, SPN Resolution & Clock-Skew Triage Pack

An original Apache-2.0 Knowledge Image for enterprise infrastructure and identity engineers debugging Kerberos v5 and HTTP SPNEGO authentication: SPN canonicalization and duplicate-SPN conflicts, keytab KVNO/enctype mismatches (`AES256-CTS-HMAC-SHA1-96`), clock skew (`KRB_AP_ERR_SKEW`) and TGT renewal, and `KRB5_TRACE` diagnostic workflows.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Scope      | `skills`                                                                  |
| SHA-256    | `ed3b48789a832ce0885750fb7c96157f89fce0bccf7e9728d79cc1c507315129`        |
| State root | `sha256-4b72127c634076420bc022c1f29e15050affd0152d9cdb69cddc98dca23cb288` |
| Bytes      | 13137                                                                     |
| Chunks     | 9                                                                         |
| License    | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill                               | Coverage                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `spn-resolution-and-duplicates`     | Service Principal Name (SPN) resolution, CNAME canonicalization, and duplicate SPNs |
| `keytab-kvno-and-enctype-matching`  | Keytab KVNO rotation, AES256/AES128 enctype parity, and eliminating RC4             |
| `clock-skew-and-ticket-lifetimes`   | KRB_AP_ERR_SKEW 5-minute tolerance, renewable TGTs, and UDP vs TCP fragmentation    |
| `krb5-trace-and-delegation-hygiene` | Using KRB5_TRACE=/dev/stderr and restricting unconstrained Kerberos delegation      |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/kerberos-spnego-troubleshooting-pack/build.mjs
node --test examples/kerberos-spnego-troubleshooting-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Mount with `@knolo/mcp@0.2.6`

Pinned package versions verified on `staging`:

- `@knolo/mcp@0.2.6`
- `@knolo/cli@6.2.13`
- `@knolo/box@0.1.4`
- `@knolo/core@6.2.7`

```bash
npx -y @knolo/mcp@0.2.6 --config knolo-mcp.json
```

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/kerberos-spnego-troubleshooting-pack/verification/search.receipt.json \
  --pack examples/kerberos-spnego-troubleshooting-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_918f1ab833cb47c8945a629a",
  "byteSha256": "ed3b48789a832ce0885750fb7c96157f89fce0bccf7e9728d79cc1c507315129",
  "stateRoot": "sha256-4b72127c634076420bc022c1f29e15050affd0152d9cdb69cddc98dca23cb288",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/kerberos-spnego-troubleshooting-pack/verification/search.receipt.json \
  --pack examples/kerberos-spnego-troubleshooting-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-cdea966cace1f73c1e081bc0bbe31b4b232b7bdfcae21e2f8d30ab2bcb9e1cd7",
  "pack": {
    "byteSha256": "ed3b48789a832ce0885750fb7c96157f89fce0bccf7e9728d79cc1c507315129",
    "stateRoot": "sha256-4b72127c634076420bc022c1f29e15050affd0152d9cdb69cddc98dca23cb288"
  }
}
```

Tampering with `pack.byteSha256` in a copy of the receipt bundle is rejected (`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. See [`LICENSE`](LICENSE). The pack contains original technical reference notes with zero private data or credentials (`verification/export-report.json` reports zero findings).
