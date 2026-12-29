# Canvas game loop pack

An Apache-2.0 Knowledge Image for agents that build small HTML5 canvas
games for phones. It covers the loop players actually experience: an
explicit start, play, ending and score, a pause that truly freezes time,
sharp rendering within a pixel budget, touch controls that do not cover
the game, and a clean reset for the next player.

The guidance is original, written from shipping browser games, and offered
to this repository under Apache-2.0. No model calls and no private data
were used to build the image.

## Pin

| Field    | Value                                                              |
| -------- | ------------------------------------------------------------------ |
| Scope    | `skills`                                                           |
| SHA-256  | `87ef67417e063b6e4503801889d4db3d4403a372fcd838cd3317c1b3e6beca23` |
| State    | `sha256-ac9da49eb197967bffd1760220751aece4d857747354f902aa105ce7ff18f15a` |
| Bytes    | 27,262                                                             |
| Chunks   | 25                                                                 |
| License  | Apache-2.0                                                         |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin.

## Contents

| Skill                     | What it covers                                              |
| ------------------------- | ----------------------------------------------------------- |
| `clear-game-loop`         | Named states: menu, playing, paused, ended with score       |
| `pause-freezes-time`      | Accumulated game time; deadlines survive a pause            |
| `adaptive-dpr-budget`     | Sharp canvas within a total-pixel budget on low-end phones  |
| `touch-targets-overlay`   | 48px transparent overlay controls, `touch-action: none`     |
| `clean-reset-next-player` | Per-run factory reset; permanent progress kept separately   |

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/canvas-game-loop-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER`
overrides it), runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

## Mount and query as a second agent

Point a mount config at `verification/skills.v5` and
`verification/policy.json` (see the Windows pack README for the config
shape), then:

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/canvas-game-loop-pack/query.mjs "pause freezes time"
```

The query returns the receipt id. Export, verify, and cite it:

```bash
knolo receipt export <qr_...> --config knolo-mcp.json --redact --out search.receipt.json
knolo receipt verify search.receipt.json --pack verification/skills.v5
knolo receipt cite search.receipt.json --pack verification/skills.v5 \
  --out verified-answer.json
```

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`pause freezes time` against this image. `knolo receipt verify` returned
`ok: true` with the pin above (`verification/search.verify.json`), and
`knolo receipt cite` produced `verification/verified-answer.json`.
Flipping one byte of a copy of the image is rejected
(`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. The pack contains only original notes; no memory,
transcripts, credentials, or private data. `knolo-box export` reported no
findings for the exported scope (`verification/export-report.json`).
