# Did the first usable departure change?

A passenger is at Quay at 00:07 UTC on Saturday, 6 February 2027. They need a direct walk-up service to Depot that **leaves before 00:14**. Can they still make it after the timetable correction?

| Bulletin   | First usable trip | Service date | Departure on Saturday | Meets cutoff |
| ---------- | ----------------- | ------------ | --------------------- | ------------ |
| Original   | N74               | Friday       | 00:12                 | Yes          |
| Correction | N75               | Saturday     | 00:15                 | No           |

Both search receipts verify. Both contain the same trip list and base service dates. The correction replaces the calendar exceptions and withdraws the addition of Friday’s EXTRA service. The Friday departure at 24:12 belongs to Saturday on the clock. Applying the exception to Saturday, or appending the replacement to the old bulletin, gives the wrong answer.

## Run locally

From the repository root with Node 24 and npm, run the following commands. The demo and test use local files after installation and the build.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/night-service/smoke.test.mjs
node examples/night-service/demo.mjs
```

To keep both images, their reader policies, the new redacted receipts and the outputs, give the demo a **new** directory. The following example also checks the archived correction with the CLI.

```sh
node examples/night-service/demo.mjs night-out
node packages/cli/bin/knolo.mjs receipt verify examples/night-service/proof/correction.receipt.json --pack night-out/correction/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/night-service/proof/correction.receipt.json --pack night-out/correction/files.v5
```

## Check the evidence

- [pins.json](pins.json) names the two expected image byte hashes and state roots. The caller must know which bulletin to apply. A later receipt timestamp cannot decide that.
- [pack.mjs](pack.mjs) builds each edition with Knolo Box from exactly three text cards and exports the files scope under Apache-2.0. The MCP client and server use an in-memory transport. The request is `knolo_search` for `Nightlink Quay Depot` with a three-hit limit. The CLI exports the resulting receipt with `--redact`.
- [demo.mjs](demo.mjs) runs `receipt verify` and `receipt cite`. It compares the named pin, the expected bundle digest and the object IDs. [journey.mjs](journey.mjs) reads the recorded ranges from the image. A two-hit receipt or three clipped excerpts can still verify. The resolver abstains in both cases.
- The [original receipt](proof/original.receipt.json) and [correction receipt](proof/correction.receipt.json) have their parsed verification and citation outputs in [checks.json](proof/checks.json). The test replays both against newly built images. Fresh receipt IDs, creation times and bundle digests can differ. Do not reformat the archived bundles. Citation covers their exact bytes.

Keep the citation digest separately at handoff. The live example retains it at export time. The archived replay takes it from the reviewed `checks.json`. This pins the exact byte ranges as well as the rest of the bundle. A fresh citation for a different file cannot tell you what the sender originally shared. A digest supplied by an untrusted party cannot establish authorship.

The local timetable rule rejects N70 because it has left, N71 because its service is removed, N72 because pickup is forbidden and N73 because drop-off is forbidden. It compares the remaining departures in UTC. The reasoning and cutoff are application logic. A [verified citation](../../docs/guides/verified-answer.md) checks receipt integrity and cannot establish that the timetable is true or current.

## Scope and reuse

All code, data and prose in this example are original and licensed under Apache-2.0. The network, stops and timetable are fictional. The compact tables use the service-day, exception and boarding concepts in the [GTFS Schedule reference](https://gtfs.org/documentation/schedule/reference/). They describe one stop pair and two explicit service dates in UTC. Real feeds, daylight-saving transitions, transfers, booking and live updates are outside this example.

For a different evidence set, keep the [pack sharing](../../docs/guides/pack-share-mount.md) and [receipt workflow](../../docs/guides/receipt-bundle.md). Replace the cards, define the application’s evidence requirements and review the new pins independently before relying on them.
