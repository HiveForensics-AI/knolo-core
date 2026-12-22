# DeepSeek Harness (DSH)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) can launch the published Knolo MCP server over stdio through its `@deepseek-ai/dsh-mcp-client` plugin. Knolo does not call a model and does not read an API key; the host owns the model.

Add a `mcp-knolo` entry under `insert:` in the DSH profile patch (`transport: stdio`, `command: npx`, `args: ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/path/knolo-mcp.json"]`). See [`examples/deepseek-harness`](../../examples/deepseek-harness) for the complete profile-patch snippet, a tiny pinned image setup, a stdio smoke script and captured output.

Tools exposed by the legacy mount are `knolo_search`, `knolo_get`, `knolo_verify`, `knolo_status` (and optional KAR/KITE tools when the config includes those blocks). DSH exposes them as `mcp__knolo__*`.

A receipt is an integrity check; it does not mean a claim is proven.

## Related

- [`examples/deepseek-harness`](../../examples/deepseek-harness)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Share a box image and mount it](../../docs/guides/pack-share-mount.md)

---

## License

Apache-2.0
