# FDM 3D-Printing Preflight Knowledge Pack

An original **Apache-2.0** Knowledge Image for CAD, slicing, and print-farm AI
agents. It encodes deterministic FDM engineering rules—overhang stepover limits,
bridge spans, mating radial clearances, nozzle-multiple wall thicknesses,
polymer thermal/enclosure envelopes, and Z-axis anisotropy—paired with an
offline preflight evaluator and verifiable `@knolo/mcp` query receipts.

No model calls, private data, transcripts, or memory were used to build or test
this pack.

## Pin

| Field   | Value                                                                    |
| ------- | ------------------------------------------------------------------------ |
| Scope   | `skills`                                                                 |
| SHA-256 | `dd8dede24bc1b383a537b56821d61455f1e7b2889ae1b1e1aea564eec02f7a88`       |
| State   | `sha256-bf94d14edfe319b60c6142a94df2331a5ac84b2985b28cea794dfa5e6153840a` |
| Bytes   | 36,037                                                                   |
| Chunks  | 29                                                                       |
| License | Apache-2.0                                                               |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` produces identical bytes when
LF line endings are preserved.

## Contents

| Skill                                    | What it covers                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `fdm-overhang-and-bridge-limits`         | 45-deg support-free limit, `h * tan(theta) <= 0.5 * w`, 25 mm bridge cap      |
| `fdm-clearance-and-fit-tolerances`       | Press/snug/sliding/print-in-place radial clearances, hole & teardrop rules    |
| `fdm-wall-thickness-and-nozzle-multiples`| `2 * nozzle` floor, 1.6 mm structural floor, 4-loop load-bearing shells       |
| `fdm-material-bed-and-enclosure-matrix`  | PLA/PETG/ABS/ASA/TPU thermal & enclosure bounds, brim rules                   |
| `fdm-orientation-and-anisotropy`         | XY vs Z strength alignment, height-to-base stability, bottom chamfers         |
| `fdm-preflight-gate-protocol`            | Fixed 5-gate deterministic `PASS` / `WARN` / `REJECT` decision protocol       |

## Rebuild and verify end-to-end

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/fdm-3dprint-preflight-pack/build.mjs
node examples/fdm-3dprint-preflight-pack/verify-pack.mjs
```

`verify-pack.mjs` checks all five stages offline:

1. Runs `preflight.mjs` against both synthetic fixtures (`pass-fluted-desk-cup.json` -> `PASS`, `fail-thin-abs-bracket.json` -> `REJECT` across all 5 gates).
2. Rebuilds `skills.v5` into an isolated publisher home and asserts byte-for-byte SHA-256 identity.
3. Mounts a copied `skills.v5` over real stdio `@knolo/mcp` (`query.mjs`) and asserts hits + `qr_` receipt id.
4. Exports a redacted portable receipt (`knolo receipt export --redact`), verifies it (`knolo receipt verify`), and cites it (`knolo receipt cite`).
5. Flips one byte of a disposable copy of `skills.v5` and asserts `knolo receipt verify` rejects it.

## Run the offline preflight evaluator

```bash
node examples/fdm-3dprint-preflight-pack/preflight.mjs examples/fdm-3dprint-preflight-pack/fixtures/pass-fluted-desk-cup.json
node examples/fdm-3dprint-preflight-pack/preflight.mjs examples/fdm-3dprint-preflight-pack/fixtures/fail-thin-abs-bracket.json
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`ABS enclosed` against this image.

`knolo receipt verify verification/search.receipt.json --pack verification/skills.v5` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_d8c9d6ef81bb4646a28612ff",
  "byteSha256": "dd8dede24bc1b383a537b56821d61455f1e7b2889ae1b1e1aea564eec02f7a88",
  "stateRoot": "sha256-bf94d14edfe319b60c6142a94df2331a5ac84b2985b28cea794dfa5e6153840a",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite verification/search.receipt.json --pack verification/skills.v5` (`verification/verified-answer.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-12327b2bc83b060cfd5e0476bde63fd851073b112b37a51c17b5e9e3014956ad",
  "pack": {
    "byteSha256": "dd8dede24bc1b383a537b56821d61455f1e7b2889ae1b1e1aea564eec02f7a88",
    "stateRoot": "sha256-bf94d14edfe319b60c6142a94df2331a5ac84b2985b28cea794dfa5e6153840a"
  }
}
```

Flipping one byte of a disposable copy of the image is rejected
(`verification/search.verify-tampered.txt`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity, authorization, and replay check. It does not prove
that a physical printer's calibration matches nominal assumptions.

## Authorship and License

Licensed under **Apache-2.0**. Contains only original synthetic engineering
notes and fixtures; `knolo-box export` reported zero safety/privacy findings
(`verification/export-report.json`). Produced and locally tested with AI
agent assistance under the human entrant (`@junchaowangwang-max`), who stands
behind the submission and Apache-2.0 contribution terms.
