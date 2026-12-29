# Embedding model cutover pack

An Apache-2.0 Knowledge Image for search/RAG operators planning an embedding model
migration. The example reviews deployment evidence without calling a model,
writing to a vector database, or changing traffic. All manifests are synthetic.

A deceptively healthy migration can have equal-length vectors, equal record
counts and an existing rollback index while serving incompatible or stale
embeddings. Four skills make those traps actionable:

| Skill                     | Evidence gate                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `embedding-contract`      | Model/revision, dimensions, normalization, distance and input-format identity         |
| `backfill-reconciliation` | Exact inventory, document versions, duplicates, deletions and agreed source watermark |
| `shadow-routing`          | Isolated old/new generations and an atomic encoder/index route                        |
| `rollback-readiness`      | Current rollback inventory, old encoder and rollback drill                            |

## Run

From the repository root, after `npm ci` (Node 20+):

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/embedding-cutover-pack/migration.test.mjs
node examples/embedding-cutover-pack/smoke.mjs
```

The smoke creates a fresh publisher home and explicitly packs only `skills/`
with Knolo Box. A separate reader home mounts the exported image by SHA-256 and
queries the real MCP stdio server. For each of the four gates, the receipt's
returned range must identify the actual retrieved skill; the CLI exports a
redacted receipt, verifies it and cites it. The smoke also reproduces the
committed image and policy, replays the committed receipts, compares the
scenario results, and rejects a corrupt image and edited receipt. It cleans up
temporary data without modifying the checkout unless explicitly run with
`--record` to refresh the sample artifacts.

The sample pin in `verification/pins.json` is:

- SHA-256: `3c1e356d8aeb684ff41d21d49d67324ed86ce265f8eae81282a066816065af9e`
- State root: `sha256-65ae6eebc29c711a2f7f5e279c1705d8978f34c6d0c9531dc97f93887958f433`

To independently replay a redacted receipt:

```sh
node packages/cli/bin/knolo.mjs receipt verify \
  examples/embedding-cutover-pack/verification/contract-identity.receipt.json \
  --pack examples/embedding-cutover-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/embedding-cutover-pack/verification/contract-identity.receipt.json \
  --pack examples/embedding-cutover-pack/verification/skills.v5
```

## Practical scenarios

`migration.mjs` exports a pure `assess(manifest)` function; use the fixtures in
`scenarios.mjs` as the input format. The manifest models one ordered source
stream, an authoritative live-document snapshot at its barrier, and candidate
and rollback inventories. Both inventories identify their actual query
encoder, index contract and indexed document versions. Missing evidence
fails closed. The output is either `blocked` with specific reasons/gates, or
`eligible-for-quality-gates`. The latter is deliberately **not** a deploy
approval. All four gate queries are associated with their returned object IDs
and ranges in `verification/scenario-results.json`.

The 15 runnable cases include a valid control, same-sized incompatible vectors,
an equal-count missing/deleted document pair, stale versions and watermarks,
duplicate records, cross-wired shadow route, changed metric and input format,
unavailable or stale rollback, non-atomic switch and missing evidence. This
is a deterministic review of declared evidence, not a live database migration,
relevance benchmark, proof of actual synchronization or guarantee of safety.
Production readiness also needs labeled relevance tests, access-control
filter validation, operational latency/error budgets and a controlled rollout.

## Sources and license

Original Apache-2.0 guidance, code and synthetic fixtures; no third-party
content is copied or relicensed. Primary references are
[Qdrant's embedding model migration guide](https://qdrant.tech/documentation/tutorials-operations/embedding-model-migration/)
and the [pgvector index operator documentation](https://github.com/pgvector/pgvector#hnsw),
checked 2026-12-24. The scope explicitly avoids engine-specific tuning or
deployment commands. A receipt validates replay/integrity against the pinned
image, not correctness of the operational advice or supplied evidence.

Prepared with AI assistance; human contributor should review the scope,
tests, source rights and Apache-2.0 license before publishing.
