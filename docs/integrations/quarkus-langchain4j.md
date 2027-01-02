# Quarkus LangChain4j

Quarkus LangChain4j supports local stdio MCP clients configured in
`application.properties` and bound to AI services with `@McpToolBox`. The
runnable example lives in
[`examples/quarkus-langchain4j`](../../examples/quarkus-langchain4j/README.md),
with properties in
[`examples/quarkus-langchain4j/application.properties`](../../examples/quarkus-langchain4j/application.properties)
and the Java service interface in
[`examples/quarkus-langchain4j/KnoloAssistant.java`](../../examples/quarkus-langchain4j/KnoloAssistant.java).
Knolo does not call a model and does not read API keys. Quarkus owns the LLM
provider configuration.

```properties
quarkus.langchain4j.mcp.knolo.transport-type=stdio
quarkus.langchain4j.mcp.knolo.command=npx,-y,@knolo/mcp@0.2.7,--config,/absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.7` is the pinned npm release. Image hashes, state roots, policy
paths, and the audit directory remain in `knolo-mcp.json`. Tool arguments
cannot change the caller, image, or policy. A missing or relative `--config`
path fails closed. A hash, state-root, or policy-root mismatch exits with
`IMAGE_INVALID` before the MCP session starts.

## Tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning
hits. Each hit includes `objectId` and the pinned image `stateRoot`. Pass that
`imageId`, `objectId`, and `stateRoot` to `knolo_get` to inspect the authorized
passage.

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. A
policy denial returns `ACCESS_DENIED`. An unwritable `auditDir` returns
`AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/quarkus-langchain4j/smoke.mjs
```

The smoke test validates `application.properties` and `KnoloAssistant.java`,
runs adversarial validation checks against `properties-validator.mjs`,
exercises a local stdio MCP session against the pinned `examples/glama`
Knowledge Image, verifies on-disk `qr_` receipt creation, and proves
fail-closed rejection on missing config, relative config, tampered `sha256`,
tampered `stateRoot`, tampered image bytes, and unwritable `auditDir`.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
