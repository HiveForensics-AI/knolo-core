# Inngest AgentKit

[Inngest AgentKit](https://github.com/inngest/agent-kit) connects to a pinned
Knolo V5 Knowledge Image over stdio through `@knolo/mcp@0.2.5` using
`createAgent` and its built-in `MCP.Server` stdio transport in
`@inngest/agent-kit`. Knolo does not call a model and does not read an API key.

```ts
import { createAgent } from '@inngest/agent-kit';

const agent = createAgent({
  name: 'knolo-reader',
  system:
    'Use the pinned Knolo MCP tools to search and verify quotes before answering.',
  mcpServers: [
    {
      name: 'knolo',
      transport: {
        type: 'stdio',
        command: 'npx',
        args: [
          '-y',
          '@knolo/mcp@0.2.5',
          '--config',
          '/absolute/knolo-mcp.json',
        ],
      },
    },
  ],
});
```

That transport is local stdio only. It does not open a network port and does
not require a hosted vector database.

## Tools

Without a `kar` block in `knolo-mcp.json`, the server exposes `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status` (namespaced as `knolo-knolo_*`
by AgentKit under the `knolo` server name). With a `kar` block,
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify` are added.

`knolo_search` lowercases the query, keeps a quoted phrase as one whole phrase,
and treats unquoted `OR` as any remaining term. Unquoted stopwords and terms
shorter than 3 characters are dropped. Each kept term must appear as a whole
word. `knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. A receipt is an integrity check. It does not mean a claim is
proven.

`SATISFIED` from `knolo_kar_evaluate` means evidence requirements were met. It
does not mean a claim is proven. Cortex verification checks that the trace
matches the image. It does not mean the answer is true.

A pin mismatch, a policy denial, or an unwritable audit directory fails closed
and returns no hits.

## Example

The runnable offline example is
[`examples/inngest-agent-kit`](../../examples/inngest-agent-kit/README.md).
Install its dependencies with `npm ci --prefix examples/inngest-agent-kit`,
point `KNOLO_MCP_CONFIG` at an absolute `knolo-mcp.json`, and run `smoke.ts`.
The smoke runs two stdio MCP sessions without calling a model.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
