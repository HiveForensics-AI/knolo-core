# Knolo operator pack

An Apache-2.0 Knowledge Image that answers the questions people actually ask
when Knolo does not do what they expected: the MCP server will not start, a
tool returns an error code, a search finds nothing, a receipt fails to verify,
or `knolo-box` refuses to build.

Every message and behavior in it was reproduced against this checkout's
`@knolo/mcp`, `@knolo/cli`, `@knolo/box` and `@knolo/core` before it was written
down. The notes quote the real text those tools print. No model calls, no
network, and no private data were used.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `ee0e4042a8fc8ce503978030fb1af791c9f5a207cce3a7ca5a2a66237511ced6`        |
| State   | `sha256-cbab04e456b34be8302e33f147883cb11c42ee899f35ecc8e0a32717730ccdff` |
| Bytes   | 46150                                                                     |
| Chunks  | 37                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` gives the same bytes.

## Contents

| Skill                     | Answers                                                                          |
| ------------------------- | -------------------------------------------------------------------------------- |
| `mcp-refuses-to-start`    | Relative config path, SHA-256 and state-root pin errors, agent id                |
| `mcp-tool-errors`         | `ACCESS_DENIED`, `AUDIT_UNAVAILABLE`, `STATE_ROOT_MISMATCH`, `IMAGE_UNAVAILABLE` |
| `search-returns-nothing`  | Whole-word matching, stopwords, phrases, the `match` field                       |
| `receipt-verify-and-cite` | What `receipt verify` and `cite` check, and what they do not                     |
| `tampered-image-triage`   | What to do when an image or a receipt fails                                      |
| `box-build-refusals`      | `BOX_SECRET`, `--license`, and why `--allow-private` is no way out               |

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/knolo-operator-pack/build.mjs
node examples/knolo-operator-pack/verify.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify` and
`knolo-box export --license Apache-2.0` into `verification/`.
`verify.mjs` mounts that image over stdio MCP, runs one search, exports a
redacted receipt, verifies and cites it, and then proves the checks bite.

## Mount and query it

Point a mount config at `verification/skills.v5` and `verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/knolo-operator-pack/verification/skills.v5",
      "sha256": "ee0e4042a8fc8ce503978030fb1af791c9f5a207cce3a7ca5a2a66237511ced6",
      "stateRoot": "sha256-cbab04e456b34be8302e33f147883cb11c42ee899f35ecc8e0a32717730ccdff",
      "policyPath": "/absolute/examples/knolo-operator-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

Then ask it something a stuck operator would ask, such as `relative path
absolute`, or `BOX_SECRET`.

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`relative path absolute` (qr_b2970072c5964229b7275f73). `knolo receipt verify`
(`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_b2970072c5964229b7275f73",
  "byteSha256": "ee0e4042a8fc8ce503978030fb1af791c9f5a207cce3a7ca5a2a66237511ced6",
  "stateRoot": "sha256-cbab04e456b34be8302e33f147883cb11c42ee899f35ecc8e0a32717730ccdff",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/verified-answer.json`) names the bundle
hash `sha256-3576847c115d31939d1879f69b012b654d1ece7cde5fa054f119d602370355f3` and the same pack pin.

`verification/search.verify-rejected.json` records three failures, each from
a copy of the evidence with one change:

```text
imageByteFlipped   knolo: Receipt bundle pack byte digest mismatch.
queryTextEdited    knolo: Receipt bundle query text does not match its plan.
matchEdited        knolo: Receipt bundle match does not agree with its result.
```

The last two need a verifier that checks the receipt's `query` text and
`match` against the replayed plan. Older `@knolo/core` builds accept both
edits in a redacted bundle, which is why the `receipt-verify-and-cite` note
tells readers to verify with a current checkout.

A receipt is an integrity check. It does not mean a claim is proven.

## Check without rebuilding

```bash
node --test examples/knolo-operator-pack/check.mjs
```

This confirms the image matches its pin, the recorded receipt verifies and
cites, each skill has valid front matter, and no file holds a secret, a home
folder or an absolute path.

## License

Apache-2.0. The pack contains only original notes written for this repository;
no memory, transcripts, credentials or private data. `knolo-box export`
reported no findings for the exported scope (`verification/export-report.json`).
