# One microsecond apart

Two samples show 00 then 11. With a minimum spacing of 100 µs between edges, a 100 µs interval cannot accommodate both transitions. At 101 µs, either direction fits. Returning a single signed count would hide precisely what a technician needs to investigate.

This offline example maps a synthetic trace to a diagnostic rule. Knolo retrieves the matching note and records the query. Its receipt verifies a replay of that lookup. The sensor model is checked separately by walking both possible directions from every phase.

The most important failure crosses a row boundary. At times 0, 1 and 2 µs, a trace of 00 → 01 → 11 looks ordinary when inspected in pairs. The two required edges cannot be 100 µs apart. The first version returned +2. This version stops at row 3 and retrieves the evidence for a history conflict.

| Samples, time in µs | Result at 100 µs minimum spacing | Note |
|---|---|---|
| 00@0 → 01@100 | +1 | edgeunique |
| 00@0 → 11@100 | impossible in this interval | edgeconflict |
| 00@0 → 11@101 | −2 or +2 | edgealias |
| 00@0 → 01@1 → 11@2 | impossible across intervals | edgehistory |

## Check the archived example locally

Install once with `npm ci --ignore-scripts --no-audit --no-fund`. Run `npm test` from this directory. The tests recompute feasible moves, verify each archived receipt against the included image, and compare the citation with the recorded answer. This path works offline after installation and never writes to the reference directory.

For a negative control, the verifier substitutes a wrong time boundary, a different receipt, and a changed image in memory. Each must be rejected. No sensor measurements, model training or network service are involved.

## Reproduce in a fresh local directory

Use Node 20+ and npm. The first install fetches the pinned dependencies. All subsequent steps run locally. Use a new scratch directory for each run. The smoke test refuses to replace an existing proof directory.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test encoder.test.mjs
mkdir -p sandbox/managed
(
export HOME="$PWD/sandbox"
node node_modules/@knolo/box/bin/knolo-box.mjs init --config "$HOME/box.config.json" --skills "$PWD/skills" --managed-skills "$HOME/managed" --agent publisher
node node_modules/@knolo/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
node smoke.mjs
)
```

Inspect sandbox/proof/results.json for the exact input, source rows, candidate displacements, receipt verification and citation for each trace. A fresh build can have a different pin. Verify receipts against their own image.

## Scope

The model assumes clean two-channel states and a known minimum spacing between consecutive transitions. Samples are taken at integral microseconds. The interval excludes its left endpoint and includes its right endpoint. The maximum edge count is the ceiling of elapsed time divided by spacing. Each edge moves exactly one phase. Positive sequence is 00 → 01 → 11 → 10 → 00.

For each feasible signed count, keep the earliest possible last edge in integer microseconds. Earlier edges leave at least as much time for the next observation. A cancelling pair cannot improve that earliest time, so only the shortest walk for each displacement is needed. A zero move preserves the previous edge time. The initial state assumes no prior timing restriction. Per-step choices describe a prefix and may be ruled out by later samples.

The independent test enumerates idle, forward and reverse choices at every microsecond. It covers 1,344 three-sample combinations with initial phase 00, minimum spacing 1–4 µs and final time 2–7 µs. Another 128 checks cover all endpoint pairs at eight edge budgets. The replay refuses intervals above 1,024 potential edges or traces exceeding two million candidate updates. A conflict stops accumulation. All traces are constructed. No physical measurements were made.

## Reference run

The four exported receipts were checked with CLI 6.2.11, box 0.1.2 and MCP 0.2.4. Each rule query returned one hit. The following pin applies to this run only.

```text
byteSha256 3424d9d6b3d79067107b02c31ae6d7c4601e9edfd8b7fd5650682b81dadf4804
stateRoot  sha256-c4ab545c6d0f2b36f8cd2491b38ac16b93d7af6b69adae7ee6a3f037be44047c
```

AI disclosure: OpenAI Codex generated this example, synthetic traces, tests and documentation and ran the local checks.
