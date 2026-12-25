# Loop Timing Lab

An Apache-2.0 Knowledge Pack for agents that help with music loop timing. Two
loops can finish together and still drift, start late and never catch up, or
need a longer phrase before both sample rates hold whole frames. A user
usually reports this as "it lines up at the end but sounds wrong" and hands
over frame counts.

The pack splits the work in three. A local calculator turns two layers' frame
counts into exact timing numbers and names one of seven worked examples by its
path. The agent fetches that whole card from a pinned V5 image over the local
`@knolo/mcp` server. A receipt records which image and which sections
answered. The arithmetic has its own tests, so the card never has to do the
math.

The calculator and the verifier make no model calls or network requests and
use no hosted service. The pack holds no private data; all measurements are
synthetic.

## Verified image pin

- `skills.v5` SHA-256: `01abe339b9aaa59b3135f0cb788339f5ffa837a287b58dba64091223e7d30b41`
- `stateRoot`: `sha256-340cc9c06d4f18ac9ecec4323a699ff4407975b3d248422ddbac0c2211ba1327`

The same pin is in [`pin.json`](pin.json). The image is 53,646 bytes with 51
chunks from the seven cards under [`skills/`](skills/). [`policy.json`](policy.json)
denies by default and allows only chunk `query` and `read` for `box:reader`.
The image was first built with `@knolo/box` 0.1.2 and checked with
`@knolo/cli` 6.2.11 and `@knolo/mcp` 0.2.4. The workspace `@knolo/box`
rebuilds the same bytes from `skills/` when the checkout uses LF line endings,
which the repository `.gitattributes` enforces.

## Verify

From the repository root, with Node.js 20 or later:

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/loop-timing-lab/verify.mjs
```

`verify.mjs` uses only the workspace packages and runs offline. It:

1. runs [`scripts/smoke.cjs`](scripts/smoke.cjs): the calculator's arithmetic
   and routing tests, an independent oracle over 936 mixed inputs, and checks
   of the saved lookup table, receipts and image bytes;
2. checks the SHA-256 of `skills.v5` against `pin.json` and this README;
3. rebuilds the image from `skills/` with `knolo-box init` and `build` under a
   fresh temporary home, requires the same bytes, policy and pin, and runs
   `knolo-box export --license Apache-2.0`, which must report no findings;
4. runs `knolo verify skills.v5`;
5. runs `knolo receipt verify` and `knolo receipt cite` on all seven saved
   receipts and compares the output with the saved reports;
6. mounts a copy with `knolo mount add sha256:<pin>`, starts
   `knolo-mcp` over stdio, looks up each card by its quoted path, compares
   every returned section with the source file, checks that a missing path
   returns nothing, then exports, verifies and cites the seven fresh receipts;
7. confirms that a bundle naming a different image digest is rejected.

Fresh receipts, logs and mount configs go to an OS temporary directory that is
removed at the end, so the checkout is not rewritten. The saved files under
[`receipts/`](receipts/) come from the original run; the verifier does not
update them.

Direct verify and cite of one saved receipt:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/loop-timing-lab/receipts/endpoint-cancellation.receipt.json \
  --pack examples/loop-timing-lab/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/loop-timing-lab/receipts/endpoint-cancellation.receipt.json \
  --pack examples/loop-timing-lab/skills.v5
```

## Try the calculator

The calculator has no dependencies. From the repository root:

```bash
node examples/loop-timing-lab/scripts/smoke.cjs
node examples/loop-timing-lab/diagnose.cjs mixed --read
node examples/loop-timing-lab/diagnose.cjs - < examples/loop-timing-lab/examples/custom.json
```

In the `mixed` example A and B play four beats at 120 BPM and 48 kHz. A holds
96,000 frames. B starts 1,200 frames late but holds one frame fewer. At each
boundary B minus A is:

| Completed cycles |   0 |        1 |   600 | 1,200 |   1,201 |
| ---------------- | --: | -------: | ----: | ----: | ------: |
| B minus A in ms  | +25 | +24.9792 | +12.5 |     0 | −0.0208 |

A test of the last boundary alone passes at 1,200, and one more cycle puts B
ahead. The selector returns
[One endpoint hides the problem](skills/endpoint-cancellation/SKILL.md) with
its saved [receipt](receipts/endpoint-cancellation.receipt.json),
[verify report](receipts/endpoint-cancellation.verify.json) and
[citation](receipts/endpoint-cancellation.cite.json). The offline calculator
reads those references. It does not create a receipt.

`node examples/loop-timing-lab/diagnose.cjs phrase --read` shows the phrase
case. At 123 BPM a four-beat loop has a fractional frame count. The shortest
whole phrase for both 48 kHz and 44.1 kHz is 41 repeats or 80 seconds, with
3,840,000 and 3,528,000 frames.

To use your own measurements, edit a copy of
[`examples/custom.json`](examples/custom.json) and pipe it in; add `--phrase`
for the phrase question. BPM ranges from 20 to 320 with up to three decimals.
Use 1–32 beats, 1–65,536 repeats and two layers with 8,000–384,000 Hz,
1–500,000,000 frames per cycle and an optional signed start offset of up to
two seconds, in that layer's frames. One stereo frame is one time step.

## Contents

| Path                                           | Purpose                                                    |
| ---------------------------------------------- | ---------------------------------------------------------- |
| [`skills/`](skills/)                           | The seven Markdown cards; the only text in the image       |
| [`skills.v5`](skills.v5)                       | The pinned V5 image built from `skills/`                   |
| [`grid.cjs`](grid.cjs)                         | Exact integer timing arithmetic                            |
| [`diagnose.cjs`](diagnose.cjs)                 | Selects a card by path from structured timing input        |
| [`examples/cases.json`](examples/cases.json)   | The seven worked examples, one per card                    |
| [`examples/custom.json`](examples/custom.json) | A sample input to copy                                     |
| [`receipts/`](receipts/)                       | Seven saved receipt bundles with verify and cite output    |
| [`evidence/`](evidence/)                       | The saved lookup table and the `knolo verify` image report |
| [`scripts/ask.cjs`](scripts/ask.cjs)           | The MCP stdio client used by `verify.mjs`                  |
| [`verify.mjs`](verify.mjs)                     | The offline check above                                    |

The seven cards cover one-frame drift, a fixed start delay, a shared tempo
error, a shared early start, cancellation at one boundary, equal durations at
different sample rates and the shortest whole phrase.

## Why look up by path

The calculator picks the card before retrieval, so the search is the quoted
path, such as `"skills/endpoint-cancellation/SKILL.md"`. The phrase card has
nine sections and the server returns eight hits by default, so the mount sets
`maxHits: 20` and each request uses `limit: 20`. A free-text search hit can
point at an unrelated card; this pack does not rely on language search.

## Scope

The calculator accepts only structured timing data. It assumes a constant
tempo, fixed playback rates and equal cycle indices. A card cannot diagnose
clicks, loudness, resampling quality, Bluetooth latency or the musical intent
of a pickup. The result names an example; your direction, magnitude or
meeting cycle can differ. Always measure the active loop region.

A receipt is an integrity check. It records which pinned image and sections
answered a lookup. It does not certify the musical advice, the calculator, or
which files a player actually looped. See
[Share a box image and mount it](../../docs/guides/pack-share-mount.md),
[Portable receipt bundle](../../docs/guides/receipt-bundle.md) and
[Verified answer](../../docs/guides/verified-answer.md).

## Changing a card

Any edit to `skills/` changes the image bytes, so `verify.mjs` fails until the
pin and receipts agree again. Rebuild the image as in the pack and mount
guide, copy the new `skills.v5`, update `pin.json` and the pin above, then
export new receipts and their verify and cite reports from a mounted copy.

## Provenance and license

This is a Lane 3 entry for the
[Knolo Open-Source Challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294).
It ports the standalone repository
[revfactory/loop-timing-knolo](https://github.com/revfactory/loop-timing-knolo)
at commit `8254f6f59292e31f574cc7961d7e166c45a2258e`. That repository also
replays the lookups with the published npm packages. This copy drops that
replay and its lockfile and uses the workspace packages instead. The cards,
image, calculator, examples and saved receipts are unchanged.
`scripts/ask.cjs` now takes the expected `@knolo/mcp` version from its caller,
and `scripts/smoke.cjs` points at `verify.mjs` instead of the dropped replay.

OpenAI Codex and Anthropic Claude agents created the original pack,
calculator, tests and documentation, and prepared this port. The human
entrant who submits it is responsible for the contribution under Apache-2.0.
The saved receipts keep the generic test labels `receiver` and `local-check`
as the caller; they are not personal data.

The pack, source, examples, documentation and receipts are licensed under the
[Apache License 2.0](LICENSE).
