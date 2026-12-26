# Firebase Genkit

[Firebase Genkit](https://genkit.dev/docs/js/model-context-protocol/) can mount
the published Knolo MCP server over stdio using `@genkit-ai/mcp`
(`createMcpHost`). The TypeScript example is
[`examples/genkit`](../../examples/genkit/README.md) and the stdio server block
is [`examples/genkit/mcp-host.json`](../../examples/genkit/mcp-host.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

The stdio command Genkit launches is:

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL. A mount without a `kar` block exposes `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block
also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Pins, policy, and the audit directory stay in
`knolo-mcp.json`. Tool arguments cannot set the caller, the image, or the
policy.

## Fail-closed receipt gate and abstention

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. A valid receipt can still represent zero hits, a different pinned pack,
or a different question. The Genkit flow in
[`examples/genkit/src/flow.ts`](../../examples/genkit/src/flow.ts) enforces a
fail-closed host gate before releasing an answer:

1. Verifies the target mount with `knolo_verify`.
2. Searches the pinned mount with `knolo_search` and reads back the exact span
   with `knolo_get` at the search `stateRoot`.
3. Exports a caller-redacted portable `knolo-receipt-bundle-v1` with
   `knolo receipt export --redact`.
4. Verifies the bundle against the pinned `.v5` image with
   `knolo receipt verify` and mints a `knolo-verified-answer-v1` pointer with
   `knolo receipt cite`.
5. Checks pack pin binding (`byteSha256` and `stateRoot`), canonical question
   binding (`bundle.receipt.query`), returned-hit span binding, exact verified
   `.v5` span byte and `knolo_get` readback equality, and caller redaction
   (`redactedCaller: true`).

If any check fails -- including a policy-denied mount (`POLICY_DENIED`), an
invalid/blank query (`QUERY_INVALID`), an unwritable audit directory
(`AUDIT_UNAVAILABLE`), zero hits (`NO_VERIFIED_EVIDENCE`), a missing or
tampered receipt bundle, a tampered `.v5` image, a cross-pack receipt, a
cross-question receipt, a forged excerpt, or an unredacted caller -- the flow
returns `status: "abstain"` instead of releasing an answer.

## Schema compatibility note

`@knolo/mcp@0.2.7` emits JSON Schema draft 2020-12 `$schema` headers on tool
inputs (from Zod v4 / MCP SDK v2), whereas Genkit's default Ajv validator only
registers draft-07 meta-schemas. `discoverKnoloTools` in
[`examples/genkit/src/host.ts`](../../examples/genkit/src/host.ts) strips only
the draft 2020-12 `$schema` declaration in place so Genkit continues to
enforce all input property, type, and length constraints without failing on the
meta-schema URI.

## What a pass means

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, the policy root, and query
replay. `SATISFIED` on KAR tools means evidence requirements were met.

The server does not download images, write knowledge, or call a model. A
missing or relative `--config` path fails closed. An unwritable audit directory
returns `AUDIT_UNAVAILABLE` and no hits.

## Run locally

From the repository root after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
cd examples/genkit
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Node.js 20 or newer is supported. To run the root MCP contract test without
installing `examples/genkit`:

```bash
node --test packages/mcp/test/genkit.test.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
