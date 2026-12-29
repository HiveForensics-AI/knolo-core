# Why are there two 00:08 departures?

A service desk is comparing a Saturday departures screen to a transit feed.
The screen includes a Friday night bus, a Saturday extra, and a Thursday
fair shuttle. One service is cancelled on Saturday. Should the screen drop
one of the two departures at 00:08?

This Apache-2.0 pack gives a support agent three short checklists and a
runnable counterexample. All routes, dates and services are synthetic.
The checklists cover extended hours, calendar exceptions and collisions
at a page boundary. The [GTFS Schedule reference](https://github.com/MobilityData/gtfs/blob/68a4380eff479acf29f8feaa48eb002706f1868c/gtfs/spec/en/reference.md)
defines the underlying service day, time and exception conventions.

## Work the case

The stop is in UTC. NIGHT normally runs daily from 1 December 2026 to
31 January 2027 inclusive. On 2 January it is removed. EARLY runs only
on 2 January. FAIR runs only on 31 December. The board covers 00:00 up to
but excluding 00:15 on 2 January 2027.

| Trip | Service date | Raw departure | Display | Decision                      |
| ---- | ------------ | ------------- | ------- | ----------------------------- |
| N0   | 2 Jan        | 00:00:00      | 00:00   | Omit, NIGHT removed           |
| F5   | 31 Dec       | 48:05:00      | 00:05   | Keep, FAIR added              |
| E8   | 2 Jan        | 00:08:00      | 00:08   | Keep, EARLY added             |
| N8   | 1 Jan        | 24:08:00      | 00:08   | Keep, Friday NIGHT still runs |
| E15  | 2 Jan        | 00:15:00      | 00:15   | Defer to next page            |

Both 00:08 trips belong. A one-day lookback also misses F5. The
[fixture](fixture.mjs) checks the exact returned rows, then splits the
window at every whole second, including both endpoints. Each of 901 pairs
of pages must concatenate back to the original list. The example works on
fixed UTC trips. It omits frequency-based service, time changes and live edits.

## Rebuild and replay offline

From the repository root with workspace dependencies installed, build the
tools and run the example.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
npm run build --workspace @knolo/mcp
node examples/transit-service-day/verify.mjs
```

The verifier runs knolo-box in a fresh temporary home, compares the image
to [the saved pins](sample/pins.json) and mounts it in the local MCP server
using an in-memory transport. Three separate queries must retrieve the
corresponding checklist. For each query the CLI exports a caller-redacted
receipt, verifies replay and emits a citation. It also checks the committed
[verification](sample/check.json) and [citation](sample/cite.json) using
the rebuilt bytes. The receipt proves which material was retrieved.
The fixture independently tests the timetable logic.

To inspect only the saved example with the CLI built, run

```sh
dir=examples/transit-service-day/sample
node packages/cli/bin/knolo.mjs receipt verify "$dir/receipt.json" --pack "$dir/skills.v5"
node packages/cli/bin/knolo.mjs receipt cite "$dir/receipt.json" --pack "$dir/skills.v5"
```

Use `node examples/transit-service-day/verify.mjs --record` only to replace
the sample after editing the checklists. Review the new pins and receipt
before committing. The default command writes only to temporary storage.
