# Can I make the last connection in two rides?

A travel assistant found a route for 3. Its citation verifies. The rider only has
two rides left. Can they take it?

The [connection note](notes/connection.txt) contains a four-stop fare graph.
This demo builds an Apache-2.0 V5 image from four original notes, mounts it over
stdio and asks **Why does the cheapest prefix miss the last connection?**
It reads the graph from the first result with `knolo_get`. No host model, account,
travel data or network connection is needed after installation.

| Route | Quoted fare | Same citation | Independent route check |
| --- | ---: | --- | --- |
| 0 → 2 → 3 | 4 | verifies | cheapest feasible route |
| 0 → 1 → 2 → 3 | 3 | verifies | consumes three rides |
| 0 → 2 → 3 | 3 | verifies | fares add up to 4 |

A [query receipt](../../docs/guides/receipt-bundle.md) covers the retrieval.
The three proposed answers live outside it. To assess a claim, replay the
retrieval, check the path against the graph, then compare with all feasible
walks. In this example the cheapest prefix to stop 2 uses both rides.
Keeping just that prefix loses the only feasible connection to stop 3.

## Reproduce from the repository root

Use Node 24.16 or newer and npm. Install and build once.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/box --workspace @knolo/exchange --workspace @knolo/mcp --workspace @knolo/cli
node --test examples/hop-budget/solver.test.mjs
node examples/hop-budget/smoke.mjs
```

The smoke uses a temporary home, stages only the four named text files and
disables the skills, memory and transcript roots. It checks the rebuilt image
against [trip.json](trip.json), then verifies and cites both this archived
bundle and a fresh, caller-redacted export. The query is public. Each new
export has its own creation time and bundle digest.

To keep the files for another reader, pass a **new** directory. These commands
also exercise the [citation workflow](../../docs/guides/verified-answer.md)
outside the demo.

```sh
node examples/hop-budget/smoke.mjs hop-review
node packages/cli/bin/knolo.mjs receipt verify examples/hop-budget/trip.json --pack hop-review/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/hop-budget/trip.json --pack hop-review/files.v5
```

The directory contains the image, fresh receipt and its verification output.
The two commands above use the archived receipt. Its pin and recorded outputs
are below.

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_27f31f964b9b44e980013b38",
  "byteSha256": "0f3ec92f31d7fc39ce8bc0caf0973e15db9da0d55436c740f901e8be48d1511d",
  "stateRoot": "sha256-88b45780d98c344d0ef5d10eeda3ea5ef2e3eda30e9cc2bc86706c16766e8653",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-2e5924df4c69d75281f0a6284840cba28a240c0843c2980160e5bbd09da04610",
  "pack": {
    "byteSha256": "0f3ec92f31d7fc39ce8bc0caf0973e15db9da0d55436c740f901e8be48d1511d",
    "stateRoot": "sha256-88b45780d98c344d0ef5d10eeda3ea5ef2e3eda30e9cc2bc86706c16766e8653"
  }
}
```

## Apply the check to a different graph

Import `solve(n, edges, source, target, limit)` from [solver.mjs](solver.mjs).
A directed edge is `[from, to, fare]`. One edge consumes one ride. Fares are
nonnegative safe integers, and a reported optimum must fit a safe integer.
For example, adding a direct ride from 0 to 3 for 12 makes the one-label
heuristic silently overcharge the rider.

```js
import { solve, oneLabel } from './examples/hop-budget/solver.mjs';

const edges = [[0, 1, 1], [0, 2, 3], [1, 2, 1], [2, 3, 1], [0, 3, 12]];
solve(4, edges, 0, 3, 2);    // { cost: 4, path: [0, 2, 3] }
oneLabel(4, edges, 0, 3, 2); // { cost: 12, path: [0, 3] }
```

The [layer recurrence](notes/layers.txt) retains the cheapest arrival at
each **exact** ride count. It supports zero fares, cycles and parallel edges.
The demo's claim checker uses the fixture's single fare per arc. Timetables
or ticket-dependent fares require [more state](notes/dominance.txt).

The tests compare against a separate, exponential walk enumerator for tiny
graphs. In 12,288 cases on four-stop acyclic graphs, the single-label
baseline misses three answers and the layered solver misses zero. Another
26,244 checks cover three-stop directed graphs with absent, free or cost-two
arcs, including cycles and equal endpoints. These counts apply to the
enumerated cases only.

## Provenance

Winston submitted this original synthetic example. OpenAI Codex generated the
notes, code and tests and ran the checks. All example materials, including the
pack and fixture, are available under [Apache-2.0](../../LICENSE).
