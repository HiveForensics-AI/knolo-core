# Which bay after midnight?

A rider asks where to board the N7 eastbound at Mercado at 00:15 on Saturday.
The duty sheet calls this Friday 24:15. A cached answer says bay B. The
replacement notice says **bay C via the Calle Luna ramp**. Can a host reuse
the old citation after switching to the new timetable?

This fictional bilingual fixture separates two checks. Search must select
the right notice among similar departures. Then a reviewer must be able to
replay the receipt against the same edition. Neither check establishes that
an answer is true or that a given edition is the latest. The host must
choose a trusted current pin.

## Replay the included example

From the repository root after the workspace build, with no model or registry
account, run the following commands. The published `@knolo/cli@6.2.13` also
works in place of the local CLI.

```sh
d=examples/transit-notices
node packages/cli/bin/knolo.mjs receipt verify "$d/night.json" --pack "$d/mercado.v5"
node packages/cli/bin/knolo.mjs receipt cite "$d/night.json" --pack "$d/mercado.v5"
```

Revision B contains the three Markdown files in [notices](./notices/).
Its image and [redacted receipt](./night.json) travel together. The caller
was removed. The query and its terms remain public.

| Field | Pinned value |
| --- | --- |
| sha256 | `6c1515d612c4c9b917bbe23793f365d9c7185f272f82f26b63e863c6dc92b91a` |
| stateRoot | `sha256-edb7c027c740bec764eb64b3f71af8443a921abc084acd7e3fccab73c06335bc` |

## Rebuild and challenge the citation

```sh
node examples/transit-notices/smoke.mjs
```

The test uses temporary directories, local Box, MCP over stdio and the CLI.
It builds two images differing only in the eastbound night notice.
Revision A substitutes [the previous notice](./previous.md) for
[the current one](./notices/east.md). Only the three selected files are indexed.

| Search | Expected result |
| --- | --- |
| `Mercado nocturna este` | Bay B in A, bay C in B |
| `Mercado night eastbound` | Same object as the Spanish query in B |
| `Mercado night westbound` | Bay D in B |
| `Mercado diurna este` | Bay A in B |

Each revision must verify and cite its own newly exported receipt. The B
rebuild must also match the included image byte for byte and replay the
included receipt. Both verify and cite must reject the A receipt against B
with a pack digest mismatch and empty stdout. An old receipt can still
verify on the old image.

To adapt this test, change one notice between two editions, keep the
distractors, and update the expected hits and pinned artifacts together.
See the [portable bundle guide](../../docs/guides/receipt-bundle.md) for
export and redaction. New runs generate new receipt IDs and bundle hashes.

## Recorded CLI output for the included files

`receipt verify`

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_258fbef78fd64317afff9129",
  "byteSha256": "6c1515d612c4c9b917bbe23793f365d9c7185f272f82f26b63e863c6dc92b91a",
  "stateRoot": "sha256-edb7c027c740bec764eb64b3f71af8443a921abc084acd7e3fccab73c06335bc",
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
  "bundleSha256": "sha256-45e2833c59d378a6475c04273e0d3993d5ef22a70096d2913299c28375e1bfdf",
  "pack": {
    "byteSha256": "6c1515d612c4c9b917bbe23793f365d9c7185f272f82f26b63e863c6dc92b91a",
    "stateRoot": "sha256-edb7c027c740bec764eb64b3f71af8443a921abc084acd7e3fccab73c06335bc"
  }
}
```

## License

Apache-2.0 for the example, synthetic notices, image and receipt. All
locations, trips and times are fictional. Do not use them for travel.
