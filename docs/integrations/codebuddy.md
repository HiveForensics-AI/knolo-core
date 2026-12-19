# CodeBuddy

A local stdio server for Tencent Cloud CodeBuddy (CodeBuddy Code IDE / CLI), configured in `.codebuddy/mcp.json`. The server
does not listen on a port. `@knolo/mcp@0.2.5` is the published command.
A missing config fails closed.

See [`examples/codebuddy`](../../examples/codebuddy/README.md) for the sample
config and the offline smoke test:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/codebuddy/smoke.mjs
```

Do not pre-approve Knolo tools: `knolo_search` writes a query receipt to
the audit directory. A receipt is an integrity check. It does not mean a
claim is proven.
