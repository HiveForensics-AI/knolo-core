# DeepSeek Harness (DSH) — Knolo MCP integration

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) is an agent harness with a pluggable local MCP client. This example adds the read-only Knolo MCP server `@knolo/mcp@0.2.6` to a DSH profile so a DSH agent can search, read, verify and report on a pinned local Knowledge Image.

It is the "another MCP client" host route: no separate Knolo adapter code is required — DSH's `@deepseek-ai/dsh-mcp-client` launches the published stdio server and exposes its tools as `mcp__knolo__*`.

## Add the MCP server

Add this entry to the `insert:` list in your DSH profile patch (for the desktop profile on this machine that is `~/.dsh/profiles/desktop/cordis.patch.yml`; use whichever profile you run). Replace both placeholder paths with the absolute path of your pinned `knolo-mcp.json`:

```yaml
- insert:
    - id: mcp-knolo
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: knolo
        transport: stdio
        command: npx
        args: ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/path/to/knolo-mcp.json"]
        env:
          KNOLO_MCP_CONFIG: /absolute/path/to/knolo-mcp.json
        toolCallTimeoutMs: 60000
```

The stdio fields (`transport`, `command`, `args`, `env`, `cwd`) are those accepted by `@deepseek-ai/dsh-mcp-client`. A missing config fails closed inside Knolo, per Knolo's design. Restart DSH after editing the profile.

If you already have an MCP entry in the same `insert:` list, merge the `mcp-knolo` list item into that list rather than adding a second top-level `insert:`.

## Tools exposed

`knolo_search`, `knolo_get`, `knolo_verify`, `knolo_status` (plus the optional KAR/KITE tools if your config includes those blocks). They are exported to the DSH agent as `mcp__knolo__knolo_search`, etc.

## Build a tiny image and smoke-test

Build a pinned image first (this example is a one-line throwaway pack):

```bash
export HOME=/tmp/knolo-demo-home
mkdir -p "$HOME/skills/dsh-knolo-demo" "$HOME/managed-skills"
printf '%s\n' 'The DSH Knolo smoke test says the launch code is kestrel-42.' > "$HOME/skills/dsh-knolo-demo/SKILL.md"
npx -y @knolo/box@0.1.4 init --config "$HOME/box.config.json" --skills "$HOME/skills" --managed-skills "$HOME/managed-skills" --agent publisher
npx -y @knolo/box@0.1.4 build --config "$HOME/box.config.json"
```

That writes `$HOME/.knolo/box/knolo-mcp-shared.json`. Then run the DSH-style MCP stdio smoke:

```bash
KNOLO_MCP_CONFIG="$HOME/.knolo/box/knolo-mcp-shared.json" node examples/deepseek-harness/smoke.mjs kestrel-42
```

The script performs `initialize → tools/list → knolo_status → knolo_search → knolo_verify`. If `npx` is not on PATH (for example a minimal sandbox), point `KNOLO_MCP_BIN` at the installed `@knolo/mcp/bin/knolo-mcp.mjs`; the script then runs it with Node directly. This is how the captured output in `smoke-output.txt` was produced: Node 24, `@knolo/mcp@0.2.6`, a one-line `@knolo/box@0.1.4` skills image.

Verified result (full capture in `smoke-output.txt`):

- `INIT knolo 0.2.6`
- `TOOLS 4 knolo_search,knolo_get,knolo_verify,knolo_status`
- `knolo_status` → one mount `skills` with `stateRoot sha256-0a8c08...`, `status "ready"`
- `knolo_search` for `kestrel-42` → 1 hit, with `stateRoot`, `planRoot`, `resultRoot` and a receipt id
- `knolo_verify` → `valid: true`

Receipts are integrity checks, not truth claims.

## Related

- Knolo docs: [`docs/guides/pack-share-mount.md`](../../docs/guides/pack-share-mount.md), [`docs/guides/verified-answer.md`](../../docs/guides/verified-answer.md)
- `@knolo/mcp` package README: [`packages/mcp/README.md`](../../packages/mcp/README.md)
- DSH MCP client: `@deepseek-ai/dsh-mcp-client` (configured under the DSH profile)

## License

Apache-2.0
