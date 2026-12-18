# Unicode triage in English and French

Use these three cards to reproduce a broken preview. If a string ends in
a bare letter, a single regional indicator or an unexpected emoji, look up
the symptom in either language. Each card includes the literal sample,
its code points and both byte and code-unit counts.

| English   | Français | One grapheme           | UTF-16 units | UTF-8 bytes |
| --------- | -------- | ---------------------- | -----------: | ----------: |
| combining | accent   | U+0065 U+0301          |            2 |           3 |
| flag      | drapeau  | U+1F1EB U+1F1F7        |            4 |           8 |
| joiner    | jointure | U+1F469 U+200D U+1F4BB |            5 |          11 |

For example, append the flag to 197 ASCII letters. A 200-unit preview
that preserves whole graphemes should stop before the flag. With 196
letters the entire flag fits. These counts do not measure screen columns.

## Reproduce

From the repository root with Node 24 and the workspace dependencies installed:

```sh
npm run build --workspace @knolo/box
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/mcp
node --test examples/unicode-triage/smoke.mjs
```

The test writes original cards to an isolated home, runs the
[box build and export](../../docs/guides/pack-share-mount.md), mounts the
export through in-memory MCP and checks all six searches. It then
[exports and replays](../../docs/guides/receipt-bundle.md) the `drapeau`
receipt and checks its citation. No server port or account is needed.

Set `KNOLO_UNICODE_OUT` to a new directory path before running the test
to keep `skills.v5`, `policy.json` and `flag.receipt.json`. Its parent must
exist. To replay from that directory with the CLI installed:

```sh
knolo receipt verify flag.receipt.json --pack skills.v5
knolo receipt cite flag.receipt.json --pack skills.v5
```

## Sample output

Receipt IDs and bundle hashes can vary. The smoke checks both image pins.
Verification checks integrity and replay. It does not prove a claim.

`receipt verify`

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_60dc7d2807984a188cbcd2d7",
  "byteSha256": "0e81ac16837ca48dfc6ff03c993ae31b2523d935f7d48a1bff101f1891d936d1",
  "stateRoot": "sha256-d6d12e01b55f3047a1098f692d57700e30511435d6707918c67ff8b9f0fac050",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`receipt cite`

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-628fbfa0b7234db0c4e91be07ab6525b03bb1c4e3c0f87dd32c853c802ede42d",
  "pack": {
    "byteSha256": "0e81ac16837ca48dfc6ff03c993ae31b2523d935f7d48a1bff101f1891d936d1",
    "stateRoot": "sha256-d6d12e01b55f3047a1098f692d57700e30511435d6707918c67ff8b9f0fac050"
  }
}
```

The code, cards and generated pack are licensed under Apache-2.0.
