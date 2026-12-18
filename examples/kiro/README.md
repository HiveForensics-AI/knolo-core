# Kiro

Check a proposed requirement against a pinned policy before adding it to a
Kiro spec. The fixture has different refund windows for annual enterprise
plans and monthly plans. Only the enterprise rule supports the example.

## Run offline

Run these commands from the repo root with Node 20+ and workspace dependencies installed.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/kiro/smoke.mjs
node --test packages/mcp/test/kiro.test.mjs
```

The smoke uses the [two-rule fixture](../google_adk_python/prepare-fixture.mjs)
and the workspace MCP server over stdio. It checks the four read-only tools,
retrieves the 30-day rule, rejects a stale root and runs the local CLI to
export, verify and cite that search. It checks the bundle hash before deleting
the temporary files. Only stable fields are printed, including
`"integrity":"record-and-replay"` and `"citation":"knolo-verified-answer-v1"`.

The test needs no Kiro installation, model, key or network. It exercises the
server and the checked-in settings, without driving the IDE.

## Try it in Kiro

Use [mcp.json](mcp.json) for workspace settings and [knolo.md](knolo.md) for
manual steering. The [Kiro guide](../../docs/integrations/kiro.md) shows
where to put them and how to try the same policy question.

## License

Apache-2.0
