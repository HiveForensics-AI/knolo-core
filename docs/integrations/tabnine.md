# Tabnine

A local stdio server for Tabnine Agent, configured in `.tabnine/mcp_servers.json`. The server
does not listen on a port. `@knolo/mcp@0.2.5` is the published command.
A missing config fails closed.

See [`examples/tabnine`](../../examples/tabnine/README.md) for the sample
config and the offline smoke test:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/tabnine/smoke.mjs
```

Do not pre-approve Knolo tools: `knolo_search` writes a query receipt to
the audit directory. A receipt is an integrity check. It does not mean a
claim is proven.
