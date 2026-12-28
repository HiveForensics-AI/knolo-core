# Can yesterday's receipt answer today's tender question?

A buyer moves one bid deadline **earlier**. An agent replaying yesterday's
search can still verify it successfully. Which date belongs on the calendar?

This offline example builds two Apache-2.0 Knowledge Images for a fictional
tender. The [notice](notice/lakegate.md) has three deadlines. The second
image keeps those three records and adds a [correction](amendment/correction.md).
Both searches use the same words, `Lakegate deadline`.

| Lot and event | As issued | With the correction |
| --- | --- | --- |
| North bids | 4 April 2030, 14:00 UTC+02 | **3 April 2030, 11:00 UTC+02** |
| South bids | 4 April 2030, 14:00 UTC+02 | Unchanged |
| North visit booking | 22 March 2030, 09:00 UTC+01 | Unchanged |

## Run from the repository root

Install workspace dependencies first with `npm ci`.

```bash
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/tender-amendments/smoke.mjs
```

The test builds and exports the two images under a temporary directory.
It connects a local client to the Knolo MCP server in memory, searches
each image and reads every hit with `knolo_get`. It then exports each
search receipt with caller redaction and runs the CLI's `receipt verify`
and `receipt cite` against the exported bytes. No model or registry is
needed. The test removes its temporary files on exit.

## Replay the old receipt

The test also replays [one archived search](issued.receipt.json) against
the rebuilt images. The original image passes. The amended image gives a
pack byte digest mismatch. New searches produce fresh receipt IDs and bundle
digests. The two image pins and the archived bundle digest stay fixed.

| Artifact | Verified value |
| --- | --- |
| Issued SHA-256 | `a89d13f2f6bd6606bedd592fecd128bb7046579f37a326c3e77edd989c00ec2f` |
| Issued stateRoot | `sha256-6eb7f5644063dc0ab89a0461836b14b8fb4f0de59e6ea197596c55e85a038f23` |
| Amended SHA-256 | `7f8157e3338128ef0019d47cd82418eae409f4444104206d6262b87a023848a4` |
| Amended stateRoot | `sha256-debed444b2c01642ddf68177fb08e004063a04d9869dc0b57bb28172e7374c84` |
| Archived `receipt cite` bundleSha256 | `sha256-f459125204b777d0fd790a8776dd309f01d2e1ebcca245b1572c802b6d232201` |

## How to interpret the result

Both live searches return `record-and-replay` and `allow`, with three and
four hits respectively. A [citation](../../docs/guides/verified-answer.md)
identifies a checked bundle and image. Choosing the current deadline still
requires application logic.

[The example resolver](deadlines.mjs) groups records by lot and event.
Within a group it follows the explicit `Replaces` chain, regardless of
search order or which date falls later. NL2 replaces NL1. Box reports
`amendment/correction.md` with the locator `lines 1-10`, including the
trailing newline. A missing link, duplicate reference,
branch or disconnected cycle leaves the answer open for review.

This is a closed fixture with known record counts and a fixed notice
format. In a live process, check the issuer's latest publication and
completeness of the record set before acting. A replay alone cannot tell
you that another amendment exists.
