# OpenTelemetry GenAI & Multi-Agent Tracing Pack

An original Apache-2.0 Knowledge Image for AI coding, SRE, and observability
agents instrumenting multi-agent LLM applications with OpenTelemetry GenAI
semantic conventions. It covers the five highest-impact production tracing
failure modes: fractured traceparent context across threads/MCP subprocesses
(`genai-span-taxonomy`), streaming token & retry cost misattribution
(`token-cost-and-retry-attribution`), fail-closed PII and secret redaction at
span ingest (`pii-and-secret-redaction-at-ingest`), MCP stdio/HTTP tool
tail-latency diagnostics (`mcp-and-tool-latency-slos`), and deterministic
offline trace regression testing in CI (`deterministic-trace-regression-ci`).

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `94428734d126a4bd027a520dbfe05700bc9e30bc9b5a38345a99ff34f1910914` |
| State   | `sha256-4de65c15ef56c1f6482847e38ba671366918c4bc9a665757e1ca14e0fa1b6448` |
| Bytes   | 20,744 |
| Chunks  | 15 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill | What it covers |
| ----- | -------------- |
| `genai-span-taxonomy` | `invoke_agent`, `chat`, `execute_tool` span hierarchy and W3C `traceparent` propagation |
| `token-cost-and-retry-attribution` | Leaf-span token accounting, streaming `include_usage`, retry `ERROR` attribution |
| `pii-and-secret-redaction-at-ingest` | Fail-closed `SpanProcessor` secret scrubbing, SHA-256 payload hashes, zero-leak CI fixtures |
| `mcp-and-tool-latency-slos` | MCP stdio vs HTTP handshake/call splits, per-tool `timeout_ms`, error-class tagging |
| `deterministic-trace-regression-ci` | Offline `InMemorySpanExporter` CI assertions for span order, token ceilings, and retries |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/opentelemetry-genai-agent-tracing-pack/build.mjs
node examples/opentelemetry-genai-agent-tracing-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes
`FROM chunk SEARCH "traceparent" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/opentelemetry-genai-agent-tracing-pack/verification/search.receipt.json \
  --pack examples/opentelemetry-genai-agent-tracing-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_a1b2c3d4e5f60718293a4b5c",
  "byteSha256": "94428734d126a4bd027a520dbfe05700bc9e30bc9b5a38345a99ff34f1910914",
  "stateRoot": "sha256-4de65c15ef56c1f6482847e38ba671366918c4bc9a665757e1ca14e0fa1b6448",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/opentelemetry-genai-agent-tracing-pack/verification/search.receipt.json \
  --pack examples/opentelemetry-genai-agent-tracing-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-00b94c373a38e18358a898d6d23d6e291c78a2af45cc7bbfc4536c769a55bbe5",
  "pack": {
    "byteSha256": "94428734d126a4bd027a520dbfe05700bc9e30bc9b5a38345a99ff34f1910914",
    "stateRoot": "sha256-4de65c15ef56c1f6482847e38ba671366918c4bc9a665757e1ca14e0fa1b6448"
  }
}
```

Note: A receipt is an integrity check proving which pinned image and query
produced the cited excerpt. It does not mean a claim is proven.
