# Agent Squad and Knolo

A lending library checks a returned tile kit. The checklist says four amber
tiles and two blue. The tray contains three of each. Counting six tells the
desk very little. Which pieces differ, and which two records support that
comparison?

This example uses [Agent Squad](https://github.com/2FastLabs/agent-squad)
to hand a comparison from a tool-using reader to a presenter. One local
Knolo MCP server mounts the checklist and the return counts separately.
The reader and presenter are deterministic Python agents. The SDK, stdio
transport, two V5 images, searches, reads and receipts are real.

## Run from the repository root

Use Node.js 20 or newer and a fresh Python 3.11 environment. Install the
workspace dependencies first if you haven't already. The Python agents run
without a model service.

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/mcp
python -m pip install -r examples/agent-squad/requirements.txt
python -B examples/agent-squad/smoke.py -v
```

After installation and build the smoke test runs offline. It starts the
workspace server with a temporary configuration, uses it for six turns, then
disconnects and removes the fixtures and audit files. The Python SDK uses
its Bedrock _message shape_ for local tool calls. No AWS client, credentials
or model service is involved.

| Kit    | What the presenter gets        | Why                                                               |
| ------ | ------------------------------ | ----------------------------------------------------------------- |
| ROOK17 | mismatch, amber −1 and blue +1 | A spare tray mentions ROOK17 in a note. Only exact kit IDs count. |
| TERN41 | match                          | Both records explicitly count zero blue tiles.                    |
| IBIS20 | unknown                        | There is no return count.                                         |
| LARK08 | unknown                        | The same quantities refer to different revisions.                 |
| WREN33 | unknown                        | Two count sheets disagree.                                        |
| NONE99 | unknown                        | Neither collection has a record.                                  |

The test also prints both ROOK17 receipt IDs and object IDs. Receipt IDs
can vary across runs.

## Reuse the handoff

[compare_kit](./inventory.py) takes a kit ID, a connected
`MCPToolProvider` and a presenter `Agent`. The example presenter echoes the
exact message it received so the test can inspect it.

1. `GroundedAgent` captures the reader's tool results. The reader calls
   `knolo_verify`, searches both mounts, then calls `knolo_get` for each hit
   using its image, object and state root.
2. The reader gets tool text. The `ToolOutputCurator` gets structured
   callbacks. Every hit must pair with one read and its own search receipt.
   A regression test removes a conflicting hit on just one channel. The
   remaining two records would look like a match.
3. The curator passes the kit ID, decision and, for completed comparisons,
   revision, count differences and source references to the presenter.
   The reader's draft, shelf notes and unrelated records stay out of this
   message. History is explicitly empty. Use a provider for one turn at a
   time because Agent Squad temporarily replaces its callbacks.

[prepare.mjs](./prepare.mjs) generates eleven fictional objects. Both the
server and reader allow twelve hits. A full page yields `unknown` because a
duplicate could have been cut off. A larger catalogue needs its own
completeness check. The image check verifies local bytes and roots. Matching
a query receipt to a read does not prove what was physically in a tray.

Fixtures and code in this directory are covered by the repository's
Apache-2.0 license.
