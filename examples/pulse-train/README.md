# Why did a faster logic analyzer see fewer pulses?

A synthetic device sends 1,000 pulses. Each stays high for 4 ticks and
repeats every 40 ticks. The first sample falls at tick 7. Speed up the
clock by one tick and the entire train disappears.

Run these from this directory with Node.js 20 or newer. The calculator
and its tests need no packages, waveform files or hardware.

```sh
node capture.mjs 11 40 4 7 1000
node capture.mjs 10 40 4 7 1000
node capture.mjs 10 40 35 2 1000
node --test capture.test.mjs
```

| Sample spacing | High width | Offset | Pulses sampled | Visible high runs | Pulses sampled across offsets |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 11 | 4 | 7 | 363 | 363 | 363–364 |
| 10 | 4 | 7 | 0 | 0 | 0–1,000 |
| 10 | 35 | 2 | 1,000 | 1 | 1,000 |

The second clock keeps sampling the same low part of every cycle.
In the last row it misses all the low gaps. Even counting each physical
pulse as sampled can hide the fact that the display shows one long high.

## Use a different train

`node capture.mjs S P W D N` accepts integer ticks in a common unit.
S is the sample spacing (1–1,000,000), P the pulse period (2–1,000,000),
W the high width (1 through P−1), D the initial sample offset (0 through
S−1) and N the number of pulses (1–1,000,000,000).

Pulse j is high on [jP, jP+W). Samples start at D, advance by S and stop
before NP. A leading high starts a run. `seen`, `missed` and `runs` refer
to D. `minSeen`, `maxSeen`, `blindOffsets` and the first such offset
(`firstBlind`, or null) cover **all S integer offsets** for this finite
record. No probability distribution is assumed.

`cycle` counts pulses until the relative clock positions repeat. The
calculator processes at most one cycle, weighting each position by its
occurrences. For W < S it adds the visible offsets of each pulse as a
circular interval, then sums the differences in one pass. Time and
memory are O(S), independent of train length. A separate test steps
through actual sample instants in 181,545 small cases, including clocks
slower than the pulse train.

## Replay the knowledge pack

After installing workspace dependencies, run these from the repository root.

```sh
npm run build --workspace @knolo/box --workspace @knolo/mcp
node examples/pulse-train/replay.mjs
```

The script builds the five sections of [the guide](guide.md) with
`knolo-box` in a fresh temporary home and compares the exported bytes to
[pulse.v5](pulse.v5). It mounts the image on the local stdio MCP server,
searches for each card and reads its full text with `knolo_get`.
It parses five integers from each of ten examples and checks the stated
counts. It never runs text from the image as a command.

Try the query **faster clock fewer pulses**. The script exports a fresh
redacted receipt for that search and independently checks the saved
[receipt](query.receipt.json) and [verify/cite output](proof.json).
A second genuine receipt for the missing gaps also verifies, but cites
the wrong card for this question. The example rejects that substitution
by checking the retrieved object ID. Replay checks integrity. The sample
walk tests the arithmetic. Neither diagnoses a physical instrument.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/pulse-train/query.receipt.json --pack examples/pulse-train/pulse.v5
node packages/cli/bin/knolo.mjs receipt cite examples/pulse-train/query.receipt.json --pack examples/pulse-train/pulse.v5
```

- SHA-256 `90f5ffdc29850ab330d0c8d0e182588609215c3ea8bc76c21197c8c23c736ba6`
- State root `sha256-20795c65c5242ffa579e5190b3c1a99eae0724327be9e37eab6c9d53c25a9a07`

Use [policy.json](policy.json) and principal `box:reader` for another
mount. After an intentional edit to the guide, run `replay.mjs` with
`--record NEW_DIRECTORY` to stage the four replacement artifacts. Review
the new pins before updating the example. Ordinary runs only write to
temporary storage.

## Scope and license

This ideal point-sampling model omits analog effects, clock jitter,
filters and dedicated glitch capture. For instrument context see
[Tektronix on timing acquisition](https://www.tek.com/en/documents/primer/logic-analyzer-fundamentals)
and [glitches between samples](https://www.tek.com/en/blog/putting-logic-logic-analyzers).
The guide, synthetic cases and code are original and licensed under
[Apache-2.0](../../LICENSE). No third-party text or signal recording is
bundled.
