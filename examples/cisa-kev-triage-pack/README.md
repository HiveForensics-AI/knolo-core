# CISA KEV Incident Triage Knowledge Pack

An original Apache-2.0 Knowledge Image for SecOps, AppSec, and SRE AI agents
triaging vulnerabilities against the CISA Known Exploited Vulnerabilities (KEV)
catalog and Federal Binding Operational Directive (BOD) 22-01. It codifies five
deterministic operational runbooks: KEV due-date SLA overrides over CVSS base
scores, `knownRansomwareCampaignUse` escalation and retroactive compromise
hunting, time-bounded compensating controls for unpatchable assets, runtime
patch verification beyond package installation, and Linux distro backport /
reachability checks.

All five skills were authored from scratch under Apache-2.0 with zero private
data, zero credentials, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `84532453c6ff970cbb5068786a12144a53651af9f39b786cb876a77f00ca496f`        |
| State   | `sha256-a4aa41f149e65c000f5dbc04a5d5fa47929f27e0be62954e4ce5ef1e19f1f82b` |
| Bytes   | 21,879                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                              | What it covers                                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `bod-22-01-sla-triage`             | KEV `dueDate` SLA override over CVSS, exposure tiering (Tier 0/1/2), EPSS tie-breaks, EOL    |
| `ransomware-campaign-escalation`   | `knownRansomwareCampaignUse == "Known"` perimeter action, 14-day retroactive hunt, rotation  |
| `compensating-controls-unpatched`  | Ingress restriction, disabling surfaces, 14-day WAF limits, SIEM/EDR pairing, deferral audit |
| `patch-verification-and-evidence`  | `needrestart`/`lsof +L1` daemon restarts, immutable container digests, lockfiles, rescans    |
| `false-positive-and-backport-checks` | `dpkg-query`/`rpm -q --changelog`/`apk info -v`, reachability proof, fail-closed default   |

## Rebuild and verify locally

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/cisa-kev-triage-pack/build.mjs
node examples/cisa-kev-triage-pack/verify.mjs
```

`build.mjs` deterministically rebuilds `verification/skills.v5` via `knolo-box`
and exports the redacted `knolo-receipt-bundle-v1` fixture
(`verification/search.receipt.json`).

`verify.mjs` runs read-only checks without mutating tracked files:

1. Verifies `verification/skills.v5` matches `verification/pins.json` (`sha256` and `stateRoot`) and queries all five skills under `verification/policy.json`.
2. Runs `knolo receipt verify` and `knolo receipt cite` against `verification/search.receipt.json`.
3. Confirms a tampered receipt copy fails `knolo receipt verify` with a non-zero exit code.
4. Confirms `@knolo/mcp` fails closed when given a mismatched `sha256` pin.
5. Mounts `verification/skills.v5` live over stdio with `@knolo/mcp`, calls `knolo_verify` and `knolo_search`, and runs `knolo receipt export --redact`, `knolo receipt verify`, and `knolo receipt cite` on the live `qr_` receipt.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/cisa-kev-triage-pack/verification/search.receipt.json \
  --pack examples/cisa-kev-triage-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2201c15a0000111122223333",
  "byteSha256": "84532453c6ff970cbb5068786a12144a53651af9f39b786cb876a77f00ca496f",
  "stateRoot": "sha256-a4aa41f149e65c000f5dbc04a5d5fa47929f27e0be62954e4ce5ef1e19f1f82b",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/cisa-kev-triage-pack/verification/search.receipt.json \
  --pack examples/cisa-kev-triage-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-c280efa861f5c47791f9e871ffa4ee01d3742cd000ec878ce1405e5e534ef67f",
  "pack": {
    "byteSha256": "84532453c6ff970cbb5068786a12144a53651af9f39b786cb876a77f00ca496f",
    "stateRoot": "sha256-a4aa41f149e65c000f5dbc04a5d5fa47929f27e0be62954e4ce5ef1e19f1f82b"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0
