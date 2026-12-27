# Does the last part need another cut?

A shop accepts a cut list that ends flush, then asks for a reusable tail from
the same strip. The lengths still look right. The extra separation changes
the answer. This Apache-2.0 example pairs two fictional shop rules with a
single [ticket](ticket.json). All dimensions are decimal millimetres.

| End condition | Space after trims | Parts | Kerfs | Balance | Verdict |
| --- | ---: | ---: | ---: | ---: | --- |
| [Flush](skills/flush/SKILL.md) | 2390.0 | 2380.4 | 3 × 3.2 | 0.0 | Exact |
| [Return](skills/return/SKILL.md) | 2390.0 | 2380.4 | 4 × 3.2 | −3.2 | Short |

For a 100.0 mm return, the second job needs **103.2 mm more stock**.
With 2503.1 mm of stock the tail is scrap at 99.9 mm. With 2503.2 it qualifies.
Trim includes end losses. This is one-dimensional bookkeeping for a single
strip. It assumes no tolerance, defects or rearrangement.

## Run locally

From the repository root with Node 24.16+ and npm, build the required workspaces
and run the example. Use a new directory for evidence, or omit the argument
to keep only the JSON printed to stdout.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/box
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/mcp
node --test examples/cut-list-review/review.test.mjs
node examples/cut-list-review/demo.mjs cut-evidence
```

[demo.mjs](demo.mjs) follows [pack sharing](../../docs/guides/pack-share-mount.md)
and [receipt replay](../../docs/guides/receipt-bundle.md) in three temporary homes.
The publisher builds only the two sample cards and checks [the pin](pin.json).
A reader mounts the image, searches over stdio MCP and gets each returned
object at the pinned state. A reviewer verifies and cites both redacted
search receipts against a copy of the image, without the reader's audit log.

The receipt covers the query and returned object. The [calculator](review.mjs)
checks the chosen rule and computes the balance separately in integer tenths.
For a different ticket, call `review({ ...ticket, mode }, cardText)` with the
retrieved card. Ask for the end condition if it is missing. A mismatched
card is an error. The inventory threshold comes from the card.

## Check another ticket

Copy [ticket.json](ticket.json) to `my-ticket.json` and change `stockMm` to
`"2503.1"`. Keep all dimensions as decimal strings. Run both scenarios with

```sh
node examples/cut-list-review/demo.mjs my-evidence my-ticket.json
```

The return row reports `balanceMm: "99.9"` and `shortfallMm: "0.1"`.
Balance measures material left after separations. Shortfall is the extra
stock needed to cover the parts **and** the selected rule's minimum.
A flush surplus still needs review even with zero shortfall. Only the fixed
rule queries go to MCP. The ticket stays local. The summary includes derived
dimensions, so share just the image and receipt to disclose only the lookup.

## Replay one recorded search

The [sample receipt](evidence/return.json) came from `@knolo/cli@6.2.11`
using `receipt export --redact`. It includes the synthetic query. Use the
rebuilt image above to reproduce this output. New runs have their own
receipt IDs, timestamps and bundle digests.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/cut-list-review/evidence/return.json --pack cut-evidence/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/cut-list-review/evidence/return.json --pack cut-evidence/skills.v5
```

`receipt verify`

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_0375c1bdd03c440081002959",
  "byteSha256": "d18c6b8c287f16196f70677ff740756b275edeac4923b6fffdc74a134174e1c2",
  "stateRoot": "sha256-99c74addbcdb2bdb353ccea06ad167705a2fccfe9dc0aa450bb8a99b78b28e81",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`receipt cite`

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-1a240f1e5bae4800b17747195988f2f9791c6150fdaa73a43db1cf5483850f03",
  "pack": {
    "byteSha256": "d18c6b8c287f16196f70677ff740756b275edeac4923b6fffdc74a134174e1c2",
    "stateRoot": "sha256-99c74addbcdb2bdb353ccea06ad167705a2fccfe9dc0aa450bb8a99b78b28e81"
  }
}
```
