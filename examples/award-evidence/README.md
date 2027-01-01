# Award evidence · four decisions, one portable query

An agent sees a USD 150 award, a withheld USD 5 fee and two copies of a
USD 145 deposit. What can it count? The Birch example reconciles the fee
once and treats both copies as one credit. A receipt here lets a second
reader check **which guidance the agent retrieved**. It cannot prove that
a payment occurred or that an answer is correct.

This Apache-2.0 example uses only fictional records. The four source cards
are intended for local recordkeeping exercises. No bank, wallet, AI model,
account, real statement or registry connection is used during replay.

| Query | Case | Interpretation |
| --- | --- | --- |
| submission acknowledgment | [Cedar](cards/entry/SKILL.md) | One entry, no amount inferred from the prize pool |
| conditional award | [Larch](cards/award/SKILL.md) | Hold for eligibility review |
| settled deposit | [Birch](cards/credit/SKILL.md) | One USD 145 net credit |
| partial reversal | [Willow](cards/reversal/SKILL.md) | One USD 20 adjustment leaves USD 125 |
| quasar | Negative control | No hit |

## Replay from this directory

Tested with Node 22.16 on macOS. Install the challenge versions in an
isolated directory if they are not already on PATH. Only installation needs
network access.

```sh
tools="$(mktemp -d)"
npm install --prefix "$tools" --ignore-scripts --no-audit --no-fund --save-exact \
  @knolo/core@6.2.4 @knolo/box@0.1.2 @knolo/cli@6.2.11 @knolo/mcp@0.2.4
export PATH="$tools/node_modules/.bin:$PATH"
node replay.mjs
```

The runner decodes the exported V5 image into a temporary directory and
checks its [pin](pin.json). It starts a fresh stdio server with the
[reader policy](policy.json), checks the top excerpt for each case and
requires the control query to return zero hits. It exports a redacted
Birch receipt and checks its plan and hit IDs against the
[included receipt](birch.receipt.json). Both bundles must pass the CLI
verify and cite commands. Compare stdout with [verification.txt](verification.txt).
The fresh receipt gets a new ID. Only the included bundle's verification
and citation are printed. The runner removes its own temporary files.

For a second-machine check with only the CLI and Node, in a clean directory
containing the image text and receipt, run

```sh
node -e "const fs=require('node:fs'); fs.writeFileSync('skills.v5',Buffer.from(fs.readFileSync('skills.v5.base64','utf8'),'base64'),{flag:'wx'})"
knolo receipt verify birch.receipt.json --pack skills.v5
knolo receipt cite birch.receipt.json --pack skills.v5
```

## Build a separate edition

The image is a lossless Base64 representation of the skills-only export.
To rebuild from these source cards, use a clean home and an empty managed
skills folder. Never include private sources. Redacting a caller leaves
the query itself visible.

```sh
(
  export HOME="$(mktemp -d)"
  mkdir "$HOME/empty"
  knolo-box init --config "$HOME/box.config.json" --skills "$PWD/cards" \
    --managed-skills "$HOME/empty" --agent publisher
  knolo-box build --config "$HOME/box.config.json"
  knolo-box export --config "$HOME/box.config.json" --out "$HOME/export" --license Apache-2.0
  echo "$HOME/export"
)
```

Keep the rebuilt image and its own pin together. Verify the published
receipt against the supplied bytes. Rebuilding can change the pin.

OpenAI Codex generated the synthetic cases, runner and documentation.
