# LM Studio

[LM Studio](https://lmstudio.ai) (0.3.17+) is an MCP host for local models. It reads server definitions from `~/.lmstudio/mcp.json` (macOS/Linux) or `%USERPROFILE%\.lmstudio\mcp.json` (Windows) in Cursor's notation; edit it in the app via **Program → Install → Edit mcp.json**.

Add the `knolo` entry from [`examples/lm-studio/mcp.json`](../../examples/lm-studio/mcp.json), pointing `--config` at an absolute path to a Knolo MCP config with a pinned local Knowledge Image. If the file already has servers, merge the inner entry into the existing `mcpServers` object instead of pasting a second wrapper.

The server is read-only over stdio, needs no API key, and opens no port, which fits LM Studio's local-first model: local model, local image, receipt written to your `auditDir`. LM Studio confirms each tool call before running it.

Smoke test: `node examples/lm-studio/smoke.mjs` after building `@knolo/core` and `@knolo/mcp`. See the [example README](../../examples/lm-studio/README.md).
