# Which 01:45 did the caller mean?

A caller asks for **6 April 2025 at 01:45 on Lord Howe Island**. There are
two valid instants, only 30 minutes apart. A calendar assistant should ask
the caller to choose. Adding an hour to the earlier instant would book the
wrong time.

This [Apache-2.0](../../LICENSE) pack contains three original scheduling
guides and 24 sample local minutes. The example retrieves the guides through
MCP, replays the search receipt and checks the cited rows against the
runtime's time zone data. It makes no bookings.

## Run from the repository root

Use Node 20.20+ with full ICU. After installing dependencies the demo runs
offline. It needs no model, credentials or existing Box configuration.

```sh
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/wall-clock-pack/clock.test.mjs
node examples/wall-clock-pack/replay.mjs
```

The default answer is `ask-which-occurrence`. The two choices are
`2025-04-05T14:45Z` and `2025-04-05T15:15Z`. The answer includes the
chunk's object ID so a reviewer can locate it in the verified query hits.

Try another request with `node examples/wall-clock-pack/replay.mjs`
followed by a zone, a local minute and an optional UTC choice.

| Arguments | Expected outcome |
| --- | --- |
| `Australia/Lord_Howe 2025-04-06T01:45 2025-04-05T15:15Z` | `resolved` to the second occurrence |
| `Australia/Lord_Howe 2025-04-06T01:45 2025-04-05T15:45Z` | `invalid-choice` for the one-hour guess |
| `America/New_York 2025-03-09T03:00` | `resolved` to `2025-03-09T07:00Z` |
| `Pacific/Apia 2011-12-30T12:00` | `ask-for-new-time` because the entire date was skipped |
| `Pacific/Apia 2011-12-31T12:00` | `outside-pack` because this minute has no row |

## Check the evidence

1. Box rebuilds only the [skills](skills) in a temporary home and exports
   them with the Apache-2.0 license. The rebuilt bytes must match the saved
   [image](verification/skills.v5).
2. An in-memory MCP client searches for `local appointment` on a mount
   pinned by SHA-256 and state root. The CLI exports a caller-redacted
   receipt, verifies and cites it, then repeats those checks on the
   [saved receipt](verification/search.receipt.json).
3. For each receipt the client reads the recorded object IDs with
   `knolo_get` at the verified root. Both sets of rows must agree.
   For each local minute the checker tries every whole-minute offset from
   +14:00 to −14:00 and formats each candidate in the named zone with
   `Intl.DateTimeFormat`. A missing second occurrence fails this check
   even when the first one is correct.

Receipt replay establishes which chunks the query returned. Checking the
time conversions is a separate step. The offset range and minute precision
are specific to these historical cases. For other dates, consult current
[time zone data](https://www.iana.org/time-zones).

To keep a new image and receipt, run
`node examples/wall-clock-pack/replay.mjs --save my-clock-run`.
The directory must be new. Fresh receipts have their own IDs and times.

### Saved verification and citation

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/wall-clock-pack/verification/search.receipt.json --pack examples/wall-clock-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_bd84d2e3ca6c4c8fb9cbf474",
  "byteSha256": "12e6c65c89621426888d8cadcffac6da80877956c62bc1e305a35f55c66df814",
  "stateRoot": "sha256-9c0898360165eb55f3d4bd7d4fd8dff721329378c7272b9a8752fbadcd4c47b6",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```sh
node packages/cli/bin/knolo.mjs receipt cite examples/wall-clock-pack/verification/search.receipt.json --pack examples/wall-clock-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-76f67b41b36edbd878f1566aaa36748b1851516fd10ff04ddfd61ff6b39643f1",
  "pack": {
    "byteSha256": "12e6c65c89621426888d8cadcffac6da80877956c62bc1e305a35f55c66df814",
    "stateRoot": "sha256-9c0898360165eb55f3d4bd7d4fd8dff721329378c7272b9a8752fbadcd4c47b6"
  }
}
```

For independent review, the clock changes are documented for
[Lord Howe Island](https://www.timeanddate.com/time/change/australia/lord-howe-island?year=2025),
[New York](https://www.timeanddate.com/time/change/usa/new-york?year=2025)
and [Apia](https://www.timeanddate.com/time/change/samoa/apia?year=2011).
For the general export workflow see the
[receipt bundle guide](../../docs/guides/receipt-bundle.md).
