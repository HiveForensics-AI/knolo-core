# MIDI pedal check

Why does a piano keep ringing after the last Note Off? In [this four-event
clip](clip.json), key 60 is released at tick 480 with a
[zero-velocity Note On](https://microsoft.github.io/MIDI/kb/data-translation/).
The pedal comes up at tick 720 on **channel 2**. The piano on **channel 1**
is still sustaining that note. In a copy, change the last status byte from
177 to 176. The same key events now leave both channels clear.

This Apache-2.0 Knowledge Pack gives an editing assistant separate remedies
for [a held key](notes/held.md), [a deferred release](notes/deferred.md)
and [a pedal left down between phrases](notes/carry.md).

## Try it locally

Run from the repository root with the workspace toolchain. Choose a new
output directory each time.

```bash
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/midi-pedal-pack/smoke.mjs
node examples/midi-pedal-pack/demo.mjs piano-output
```

The demo builds just the three notes with Knolo Box, checks the export
against the recorded pin and mounts it with the local MCP server over
stdio. Each distinct finding triggers a fixed search. The CLI exports,
verifies and cites the redacted query receipt. Only the V5 image, policy
and redacted bundles reach the output directory. The clip stays local.
No model, registry or MIDI device is needed after setup.

To try your own event list, append its JSON path after the output directory.
Use a nonempty array of `[absoluteTick, status, data1, data2]` in playback
order, including ties. Start with all keys and pedals up. Supply complete
[MIDI 1.0 messages](https://midi.org/summary-of-midi-1-0-messages) on one port
with Note On, Note Off and [binary CC64](https://midi.org/midi-1-0-control-change-messages)
only. The checker rejects other messages, orphan releases and overlapping
instances of the same key on a channel. For binary MIDI files, decode the
messages into JSON first. A clean ending yields empty findings and no new
receipts.

## Replay the included query

The recorded query was `deferred damper release`. New queries have fresh
receipt IDs and bundle digests. These commands use the [recorded
bundle](deferred.receipt.json) with your rebuilt image.

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/midi-pedal-pack/deferred.receipt.json --pack piano-output/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/midi-pedal-pack/deferred.receipt.json --pack piano-output/files.v5
```

Recorded verification and image pin

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3592cdccedb94613a701cb74",
  "byteSha256": "b6682d668ae7a390626fb9467b58b0537d127987af0dcdd6367ef8f5f1473f07",
  "stateRoot": "sha256-ed6cf8bbb85c2abfb18a66715fc744561671a315a6a213d5ea026ca51785160e",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Recorded citation

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-19ef3ea8e2338e1627a8e7fa83a8af6c05965cabd7c6a5a048a572c45eece056",
  "pack": {
    "byteSha256": "b6682d668ae7a390626fb9467b58b0537d127987af0dcdd6367ef8f5f1473f07",
    "stateRoot": "sha256-ed6cf8bbb85c2abfb18a66715fc744561671a315a6a213d5ea026ca51785160e"
  }
}
```

The [receipt](../../docs/guides/receipt-bundle.md) checks retrieval integrity.
It cannot prove an edit is musically appropriate or predict how a particular
synth sounds. The notes and synthetic clip are original and released under
[Apache-2.0](../../LICENSE).
