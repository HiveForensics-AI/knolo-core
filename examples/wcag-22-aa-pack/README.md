# WCAG 2.2 AA accessibility pack

An Apache-2.0 Knowledge Image for frontend and AI coding agents implementing or
auditing web applications against W3C WCAG 2.2 Level AA. It packages concrete
success criteria numbers, CSS/HTML/ARIA anti-patterns, exact luminance and
geometric thresholds, and automated verification checks across five core areas:
keyboard focus visibility and unobscured focus, contrast and 320 CSS px reflow,
WAI-ARIA APG dialogs and live regions, accessible forms and authentication, and
24×24 CSS px target sizes with single-pointer mobile ergonomics.

All notes were authored from scratch under Apache-2.0 with no model calls, no
credentials, and no private data.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `83c2af9618a2120a59ddda9819ac75378c7dc9d543708c3fb440e347716f377b`        |
| State   | `sha256-645b69c91d845be5041f87c728a2ec53105dff32e1e0ec2dedab307071c9263d` |
| Bytes   | 54,299                                                                    |
| Chunks  | 39                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin alongside `verification/policy.json` and
`verification/export-report.json`. Rebuilding from `skills/` reproduces the
exact same bytes when checked out with LF line endings (enforced by the
repository `.gitattributes`).

## Contents

| Skill                           | What it covers                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `focus-visibility-and-keyboard` | SC 2.4.7 Focus Visible, SC 2.4.11 Focus Not Obscured, SC 2.1.1/2.1.2 keyboard access, `:focus-visible`, modal traps        |
| `contrast-and-reflow`           | SC 1.4.3 4.5:1/3:1 text contrast, SC 1.4.11 3:1 UI contrast, SC 1.4.10 320px reflow, SC 1.4.4 resize, SC 1.4.12 spacing    |
| `aria-dialogs-and-live-regions` | WAI-ARIA APG `role="dialog"`, `aria-modal`, `inert`, `role="status"` vs `role="alert"`, native-first HTML                  |
| `accessible-forms-and-errors`   | SC 3.3.1–3.3.3 labels & errors, SC 3.3.7 Redundant Entry, SC 3.3.8 Accessible Authentication, `autocomplete`               |
| `target-size-and-mobile-a11y`   | SC 2.5.8 24×24 CSS px target size & spacing, SC 2.5.7 Dragging Movements, SC 2.5.3 Label in Name, SC 1.3.4, reduced motion |

## Rebuild

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/wcag-22-aa-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER` overrides
it; `KNOLO_PACK_OUT` overrides the output directory), runs `knolo-box init`,
`build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0`
into `verification/`.

## Mount and query as a second agent

Only the committed files are needed. Point a mount config at
`verification/skills.v5` and `verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/wcag-22-aa-pack/verification/skills.v5",
      "sha256": "83c2af9618a2120a59ddda9819ac75378c7dc9d543708c3fb440e347716f377b",
      "stateRoot": "sha256-645b69c91d845be5041f87c728a2ec53105dff32e1e0ec2dedab307071c9263d",
      "policyPath": "/absolute/examples/wcag-22-aa-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/wcag-22-aa-pack/query.mjs "focus not obscured"
```

The query returns a `qr_...` receipt id. Export, verify, and cite it:

```bash
node packages/cli/bin/knolo.mjs receipt export <qr_...> \
  --config /absolute/knolo-mcp.json --redact --out search.receipt.json
node packages/cli/bin/knolo.mjs receipt verify search.receipt.json \
  --pack examples/wcag-22-aa-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite search.receipt.json \
  --pack examples/wcag-22-aa-pack/verification/skills.v5 \
  --out verified-answer.json
```

Run the full offline cross-platform verification suite (deterministic rebuild,
MCP stdio mount & query, redacted receipt export/verify/cite, and 1-byte tamper
rejection):

```bash
node --test examples/wcag-22-aa-pack/smoke.mjs
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`focus not obscured` against this image.

`knolo receipt verify` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_9b705b16b42b4c169893f585",
  "byteSha256": "83c2af9618a2120a59ddda9819ac75378c7dc9d543708c3fb440e347716f377b",
  "stateRoot": "sha256-645b69c91d845be5041f87c728a2ec53105dff32e1e0ec2dedab307071c9263d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/verified-answer.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-8c15dc721e4b664a6a0f2da2fd4498ec1946ee58023fd9dd5df7ed9046e0e790",
  "pack": {
    "byteSha256": "83c2af9618a2120a59ddda9819ac75378c7dc9d543708c3fb440e347716f377b",
    "stateRoot": "sha256-645b69c91d845be5041f87c728a2ec53105dff32e1e0ec2dedab307071c9263d"
  }
}
```

Flipping a single byte of the receipt bundle's `resultRoot` is rejected
(`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle query result mismatch: V5 query result root mismatch.
```

Flipping a single byte of a copy of `verification/skills.v5` is likewise
rejected with `knolo: Receipt bundle pack byte digest mismatch.`.

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. The pack contains only synthetic, original engineering guidance; no
memory, transcripts, credentials, or private data. `knolo-box export` reported
zero findings and zero overrides (`verification/export-report.json`).
