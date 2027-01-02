# LLM Agent FinOps & Failover Knowledge Pack

An original, two-pack Apache-2.0 Knowledge Pack for autonomous AI agent
operations covering prompt-cache prefix economics, multi-turn token budgeting,
provider rate-limit semantics, deterministic model-tier routing, spend circuit
breakers, and multi-provider failover runbooks.

The pack is organized as two independently pinned V5 Knowledge Images linked
through Knolo's offline composition and citation attestation workflow:

- **Upstream pack (`skills/upstream` -> `verification/upstream.v5`):**
  Four engineering skills defining LLM token economics, quadratic context
  compounding, `HTTP 429/529/503` retry semantics, and tier-routing criteria.
- **Derived pack (`skills/derived` -> `verification/derived.v5`):**
  Two operational policy skills (spend circuit breakers and failover ladders)
  that explicitly cite the upstream pack via `knolo compose create` and
  `knolo attest create --statement cited`.

No secrets, private transcripts, hosted vector database, model calls, or remote
query proxies are used. Build, composition, attestation, MCP stdio serving, and
receipt verification all run locally and deterministically.

## Verified pins

| Artifact | SHA-256 / Digest | State / Composition Root |
| --- | --- | --- |
| `verification/upstream.v5` | `19edd42cc33b3567b8c3b0e7b73d3d1ec70e9b99655a2fbdeb55bf0afa682a18` | `sha256-61a005dc4ae6fb2b716692df637d1ab3d617b36df79f0dae49b278a064d75e7c` |
| `verification/derived.v5` | `0ef6b97c694ce5bb9074a0f79308812c766304e2f387d3ac80dddf00b4d04e82` | `sha256-572a7812ca01427e5cf8384cbe66b5fb468bcded1dce03d32142012934f895b4` |
| Composition (`upstream-finops-invariants` -> `derived`) | `statement: cited` | `sha256-cb7de543a6f7df0e3c26a0020c8ab01dc4144eca7ab527b96cb4d548c73c7115` |

All pins are recorded in [`verification/pins.json`](verification/pins.json).
`verify.mjs` asserts that the committed images, `pins.json`, and this `README`
agree before exercising MCP queries, receipts, composition, and tamper checks.

## Rebuild and verify

From the repository root, with Node.js 20+ and workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/llm-agent-finops-failover-pack/verify.mjs
```

To rebuild the committed images and sample artifacts from source skills:

```bash
node examples/llm-agent-finops-failover-pack/build.mjs
```

`verify.mjs` executes six checks entirely in an OS temporary directory (leaving
the git checkout clean):

1. Verifies both `upstream.v5` and `derived.v5` with `knolo verify` and checks
   their SHA-256 and `stateRoot` pins against `pins.json` and this `README`.
2. Composes `derived.v5` citing `upstream.v5` (`knolo compose create` /
   `compose verify`), asserts the recomputed `compositionRoot` matches the pin,
   and verifies a `cited` attestation (`knolo attest create` / `attest verify`).
3. Proves fail-closed composition tampering by flipping 1 bit in the copied
   upstream member and asserting `knolo compose verify` rejects it with
   `COMPOSITION_DIGEST_MISMATCH`.
4. Starts the real local `@knolo/mcp` stdio server mounting both packs, calls
   `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`
   (against both `upstream` and `derived`), and `knolo_get`.
5. Exports a redacted portable receipt bundle (`knolo receipt export --redact`),
   verifies it (`knolo receipt verify`), cites it (`knolo receipt cite`), and
   proves fail-closed receipt tampering by mutating `pack.byteSha256`.
6. Directly verifies and cites the committed sample bundle
   `verification/search.receipt.json`.

## Direct receipt verification

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/llm-agent-finops-failover-pack/verification/search.receipt.json \
  --pack examples/llm-agent-finops-failover-pack/verification/derived.v5

node packages/cli/bin/knolo.mjs receipt cite \
  examples/llm-agent-finops-failover-pack/verification/search.receipt.json \
  --pack examples/llm-agent-finops-failover-pack/verification/derived.v5
```

A receipt or composition attestation is an integrity check against the pinned
bytes and policy root. It does not mean an operational claim or cost threshold
is universally proven.

## License and contribution disclosure

Original work licensed under [Apache-2.0](LICENSE); see [NOTICE.md](NOTICE.md)
for scope boundaries. Prepared with AI assistance and reviewed, built, and
verified locally prior to submission.
