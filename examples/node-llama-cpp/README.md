# Whole Knolo cards in a small node-llama-cpp window

A desk agent needs two facts to route a parcel. The daily log ranks first
for the courier cutoff, but it crowds out the shelf assignment. A pocket
card contains the same cutoff. Can the agent fit both rules **and** leave
room to answer?

[The adapter](./evidence.mjs) checks complete chunks on a single pinned V5
image. [The local host](./local.mjs) runs the selected tokens directly in
a CPU sequence with [node-llama-cpp](https://node-llama-cpp.withcat.ai/).
No server, API key or model download is involved at runtime.

## Run the smoke tests

From the repository root with Node 24 and npm, run

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node --test examples/node-llama-cpp/smoke.mjs
```

The tests build images, enforce policy, replay receipts and exercise the
exact-fit boundary, including a one-unit miss. A byte counter stands in for
the tokenizer so this path needs no native add-on or weights.

## Try a local GGUF

Use a trusted chat model already on disk. The following commands install
the optional CPU binding locally in the example on Linux x64 and run it.
On Windows x64 use `@node-llama-cpp/win-x64@3.22.5` as the last package and
pass a Windows absolute path.

```sh
npm install --prefix examples/node-llama-cpp --ignore-scripts --no-save --no-package-lock --omit=optional node-llama-cpp@3.22.5 @node-llama-cpp/linux-x64@3.22.5
node examples/node-llama-cpp/local.mjs /absolute/path/to/chat.gguf
```

The example requests a 256-token window, reads the actual sequence size,
and reserves 56 tokens for the reply. It emits one JSON record per image.
The second image exchanges the two shelf assignments. The host starts
both generations with an empty history and a fresh grammar state.

Observed with [Spark X2.6 1.7B Q8_0](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF)
using its Jinja template on Linux and Windows x64 with Node 24.24.0

| Image    | First choices | Fitted input | Output | Shelves at 17:59, 18:00, 19:00 |
| -------- | ------------: | -----------: | -----: | ------------------------------ |
| Original |           430 |          143 |     37 | A, B, B                        |
| Swapped  |           430 |          143 |     36 | B, A, A                        |

These are two synthetic examples. Token counts and answers can differ.
The grammar allows either shift and either shelf. [The checker](./dispatch.mjs)
requires the two extracted sentences for each rule to agree exactly with
the selected cards before applying the time boundary. A valid-looking
guess or an incomplete output yields `uncorroborated-rules`. The demo
prints source references and outcomes. It removes the temporary images
and receipts on exit, so those references are for inspection during the run.

## Reuse the adapter

1. Supply a trusted `@knolo/tools` service, caller, image ID, one to three
   required queries and the task. The caller needs query and read grants.
   Keep caller identity and scope under host control.
2. Pass `chatEncoder(model, resolveChatWrapper(model))` as `encode`. Each
   query contributes up to three hits from its first page. Only all-term
   matches with a complete, byte-identical read qualify. A shared object
   appears once in the prompt and keeps a source reference for each query.
3. The planner counts up to 27 fully wrapped prompts, including special
   tokens. Of the combinations that leave the reply allowance, it chooses
   the lowest sum of ranks, breaking ties by token count then search order.
   Tokenizing fragments separately can give a different budget.
4. On success, feed `input.tokens` unchanged to an empty sequence, enforce
   `input.reserve` and verify the retained prefix. Keep `input.cards` inside
   the authorized host. Missing matches, partial-only results or an
   impossible fit yield `abstain` without tokens. Permission, integrity
   and receipt failures throw. Stop generation on either path.

Each receipt covers a search page. The host owns subset selection, prompt
assembly and output checks. Keep a private audit directory and adequate
retention if you need to replay receipts later. This fixture trusts the
card publisher and assumes each card states one rule. A complete chunk
can still contain conflicting, irrelevant or malicious text. Define an
appropriate validator for your own data before acting on a reply.
