# Check a Knolo citation in Promptfoo

A search returns the words `core.autocrlf=true` twice, once in a skill
description and once in its explanation. A string match would accept either
source. Ask for the **second** hit and this assertion checks which one the
answer actually cited.

## Try it

From the repository root with Node 24.16.0 and npm, install the workspace
dependencies once, build the core package and run the local tests.

```sh
npm ci
npm run build --workspace @knolo/core
node --test examples/promptfoo/citation.test.mjs
```

For the host smoke test, use Promptfoo 0.128.0. The first `npx` run may
download the CLI. Run these commands from the example directory with Bash.

```sh
cd examples/promptfoo
export PROMPTFOO_DISABLE_TELEMETRY=1 PROMPTFOO_DISABLE_UPDATE=1
npx --yes promptfoo@0.128.0 eval -c promptfooconfig.yaml --no-cache --no-write --no-share
```

With an installed CLI, substitute `promptfoo` for `npx --yes promptfoo@0.128.0`.
The Echo provider passes the example answers to the grader locally. No model,
API key, MCP server or external judge is needed.

Expect three passing tests. The first requires acceptance. The other two use
`not-javascript` to require rejection.

| Candidate            | Expected verdict | Why                                           |
| -------------------- | ---------------- | --------------------------------------------- |
| Hit 2, bytes 146–164 | Accept           | Exact phrase at the requested hit             |
| Hit 1, bytes 167–185 | Reject           | Same words in the wrong hit                   |
| Hit 2, bytes 166–196 | Reject           | The answer says LF where the source says CRLF |

As a control, change the second test to `javascript` and rerun it.
It should fail with `Wrong returned span`. Restore the original test afterwards.

## Grade a model response

Keep the `javascript` assertion and set its `config.span` in the trusted test
case. Replace Echo and the prompt with your provider and question. Give the
model the numbered returned passages and their byte positions. Ask for a JSON
object or a string containing just that object.

```json
{ "span": 2, "start": 146, "end": 164, "quote": "core.autocrlf=true" }
```

- `span` counts from 1 in the receipt's returned list. It must equal the
  expected hit selected by the test author.
- `start` is inclusive and `end` is exclusive. Both count UTF-8 **bytes**
  from the start of the original chunk. A partial window keeps its original
  coordinates. Cutting a multibyte character fails.
- `quote` must match the selected bytes exactly, including case and line
  endings. Empty or whitespace-only quotations fail.

## What the check establishes

The example uses the committed [Windows CI pack](../windows-node-ci-pack/README.md).
On import it checks the SHA-256 digest of the exact receipt file, replays the
redacted query against the V5 image and requires an allowed decision. It keeps
a copy of each returned window. A wrong digest, failed replay or invalid
test configuration throws a setup error. A wrong answer scores zero without
including the supplied text in the reason.

For your own [receipt bundle](../../docs/guides/receipt-bundle.md), replace
the two file paths and pin in [citation.mjs](./citation.mjs). Obtain the
expected digest from a trusted release or a file you independently reviewed.
Keep that value outside the candidate response. An image alone cannot select
which receipt or window the evaluator intended.

A passing quote can still be irrelevant or too short to support the claim.
Use a separate check for relevance, completeness or factual accuracy. Review
your provider and logging settings before using private data.
