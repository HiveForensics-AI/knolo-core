# Review subtitles without indexing dialogue

An editor can show which rule flagged a caption without sharing the script.
Cue 2 in the bilingual [demo](demo.srt) starts 200 ms before cue 1 ends and
fits 23 grapheme clusters into a second. The report points to two separate
editing notes. Each note has its own replayable receipt.

This Apache-2.0 example includes four original house rules for a single
subtitle track. They are review prompts. Check the video before editing.

| Rule | When to review |
| --- | --- |
| [SRT01](skills/timing/SKILL.md) | A cue overlaps an earlier cue. Touching edges are fine. |
| [SRT02](skills/pace/SKILL.md) | More than 17 grapheme clusters per second, counting a row break as a space. |
| [SRT03](skills/width/SKILL.md) | A trimmed line exceeds 42 grapheme clusters. |
| [SRT04](skills/rows/SKILL.md) | A cue occupies more than two rows. |

## Try it

From the repository root after `npm ci` and `npm run build`, run the
following offline. Use a new directory for each export.

```bash
node --test examples/caption-qa/smoke.mjs
node examples/caption-qa/run.mjs examples/caption-qa/demo.srt caption-review
```

Replace the demo path with a UTF-8 plain SRT file. Use sequential numbers
from 1, ordered starts, positive durations, blank cue separators and
`HH:MM:SS,mmm --> HH:MM:SS,mmm` timing. The parser rejects markup and
positioning tags. Use plain text for this example. Omit the output
directory to print JSON only. Omitting both arguments runs the demo.

## What travels

The [box build](../../docs/guides/pack-share-mount.md) uses a fresh home
and only the four checked-in skills. It checks the rebuilt pin against
[pin.json](pin.json) before mounting with `@knolo/mcp` in memory. Each
distinct rule triggers one `knolo_search`, even if hundreds of cues match.
The only search terms are the public rule IDs. No model or registry is used.

The output directory contains the image, policy, report and one redacted
[receipt bundle](../../docs/guides/receipt-bundle.md) per triggered rule.
The report includes cue numbers, counts and timing measurements. Treat
those as private if needed. To share just the rule lookup, send the image
and its receipt. Redaction leaves the query in a receipt, which is why
dialogue stays out of the search.

A receipt verifies the lookup and authorization. It cannot establish
whether a cue needs editing or authenticate the measurements in the report.

## Replay the recorded lookup

The image is rebuilt from the four Markdown files. The byte SHA-256 is
`42cd200f7e8034dcc8bffb8e1885a8405109086941804796a514b5395766743b` and the
state root is `sha256-351a05fcf2875477a6590bdb37062d18d8cef501f3315ba3b090751ef931d675`.
Replay the [recorded bundle](SRT01.receipt.json) against the rebuilt
image. Fresh receipt IDs, timestamps and bundle digests vary by run.

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/caption-qa/SRT01.receipt.json --pack caption-review/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/caption-qa/SRT01.receipt.json --pack caption-review/skills.v5
```

Recorded output from `receipt verify`

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_59e1f44f0c014868a113e2c3",
  "byteSha256": "42cd200f7e8034dcc8bffb8e1885a8405109086941804796a514b5395766743b",
  "stateRoot": "sha256-351a05fcf2875477a6590bdb37062d18d8cef501f3315ba3b090751ef931d675",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Recorded output from `receipt cite`

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-8b6dc2977df67c39c5d8a44b4d81fcd99a094823ba88cff68028f8c6546a6b4a",
  "pack": {
    "byteSha256": "42cd200f7e8034dcc8bffb8e1885a8405109086941804796a514b5395766743b",
    "stateRoot": "sha256-351a05fcf2875477a6590bdb37062d18d8cef501f3315ba3b090751ef931d675"
  }
}
```
