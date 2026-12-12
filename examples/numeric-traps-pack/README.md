# Numbers that lie

An Apache-2.0 Knowledge Image about the JavaScript arithmetic mistakes that an
agent makes without noticing: money that drifts by a hair, ids that change
digits after `JSON.parse`, halves that round the wrong way, blank text that
becomes zero, a remainder that goes negative, and numbers that print in a
different shape than they were typed.

Nothing in it is taken on trust. Every claim in the notes is written as
`expression // result`, and `claims.mjs` runs each expression and fails if the
engine disagrees with the note. A reader can check the whole pack with
`node` and no network.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `f1da595db0bf0583e31f838fffca07518381193770f1db2868f394b1bc290aa5`        |
| State   | `sha256-6b7af1a5f0d4e2b05e7b394235a3602f28257b7d1e4521ea8a67f6c6e71babfd` |
| Bytes   | 37996                                                                     |
| Chunks  | 30                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin. Rebuilding from `skills/` gives the same bytes.

## Contents

| Skill                    | What it answers                                                   |
| ------------------------ | ----------------------------------------------------------------- |
| `money-and-floats`       | Why `0.1 + 0.2` is not `0.3`, and how to hold and split money     |
| `large-integers-and-ids` | Integers above 2^53, ids through `JSON.parse`, `BigInt`, versions |
| `rounding-surprises`     | `Math.round` vs `toFixed`, negative halves, banker's rounding     |
| `parsing-and-coercion`   | `Number`, `parseInt`, blank input, `NaN`, the default `sort`      |
| `remainders-and-int32`   | `%` signs, 32-bit wrap in bitwise operators, division by zero     |
| `printing-numbers`       | Exponent text, `toFixed`, JSON and `NaN`, locale separators       |

Each skill has the same shape: what goes wrong (with runnable lines), what to
do instead (also runnable), and three or four rules for an agent. There are
118 claims in all.

## Check the claims

```bash
node examples/numeric-traps-pack/claims.mjs
```

```text
118/118 claims hold
```

The script reads every ` ```js ` fence in `skills/`, takes each line of
the form `expression // result`, evaluates it in a fresh `vm` context and
prints the result with Node's `inspect`. A result of `throws TypeError` means
the expression must throw that error. If a future Node changes a result, the
check names the line, what the note says and what the engine returned.
`node claims.mjs --fill` writes the real result in place of a `// ?` marker,
so a note is never typed from memory.

The claims are about ECMAScript behaviour, so they hold on any platform. Two
use `Intl.NumberFormat` (`de-DE`, `en-IN`, `en-US`), which needs the full ICU
data that Node ships by default.

## Rebuild

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/numeric-traps-pack/build.mjs
node examples/numeric-traps-pack/verify.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify` and
`knolo-box export --license Apache-2.0` into `verification/`.
`verify.mjs` mounts that image over stdio MCP, runs one search, exports a
redacted receipt, verifies and cites it, and then proves the checks bite.

## Mount and query it

Point a mount config at `verification/skills.v5` and `verification/policy.json`:

```json
{
  "agentId": "pack-reader",
  "auditDir": "/absolute/audit",
  "mounts": [
    {
      "id": "skills",
      "path": "/absolute/examples/numeric-traps-pack/verification/skills.v5",
      "sha256": "f1da595db0bf0583e31f838fffca07518381193770f1db2868f394b1bc290aa5",
      "stateRoot": "sha256-6b7af1a5f0d4e2b05e7b394235a3602f28257b7d1e4521ea8a67f6c6e71babfd",
      "policyPath": "/absolute/examples/numeric-traps-pack/verification/policy.json",
      "agents": ["pack-reader"],
      "principal": "box:reader"
    }
  ]
}
```

Then ask it what an agent would ask before doing arithmetic, such as
`money cents rounding`, `large id JSON`, or `NaN parseInt`.

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for
`money cents rounding` (qr_44d27ee4809240dd96e32090). `knolo receipt verify`
(`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_44d27ee4809240dd96e32090",
  "byteSha256": "f1da595db0bf0583e31f838fffca07518381193770f1db2868f394b1bc290aa5",
  "stateRoot": "sha256-6b7af1a5f0d4e2b05e7b394235a3602f28257b7d1e4521ea8a67f6c6e71babfd",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/verified-answer.json`) names the bundle
hash `sha256-bbc71658da73cf0cf3f3b3253a167dd679107fb02df1c6e8827c3837c894bf39`
and the same pack pin.

`verification/search.verify-rejected.json` records three failures, each from
a copy of the evidence with one change:

```text
imageByteFlipped   knolo: Receipt bundle pack byte digest mismatch.
queryTextEdited    knolo: Receipt bundle query text does not match its plan.
matchEdited        knolo: Receipt bundle match does not agree with its result.
```

A receipt is an integrity check. It does not mean a claim is proven. Here the
claims are proven a second way: `claims.mjs` runs them.

## Check without rebuilding

```bash
node --test examples/numeric-traps-pack/check.mjs
```

This confirms every claim holds, the image matches its pin, the recorded
receipt verifies and cites, a flipped byte is rejected, each skill has valid
front matter, and no file holds a secret, a home folder or an absolute path.

## Scope

The notes describe JavaScript (ECMAScript) numbers and `Intl`. They do not
cover other languages' arithmetic, decimal libraries, or any one framework.
Where the right answer is "use a decimal library" the note says so and stops.

## License

Apache-2.0. The pack contains only original notes written for this repository;
no memory, transcripts, credentials or private data. `knolo-box export`
reported no findings for the exported scope (`verification/export-report.json`).
