# LM Studio

LM Studio (0.3.17 or newer) reads MCP servers from `mcp.json`. The sample,
[`mcp.json`](mcp.json), runs the published stdio server. There is no URL, no
port, no model call and no API key. LM Studio runs the local model; Knolo only
supplies evidence.

## Install

1. In LM Studio open the **Program** tab, choose **Install**, then **Edit
   mcp.json**. The file lives at `~/.lmstudio/mcp.json`
   (`%USERPROFILE%\.lmstudio\mcp.json` on Windows).
2. Merge the `knolo` entry from [`mcp.json`](mcp.json) into `mcpServers`.
3. Replace `/absolute/knolo-mcp.json` with the absolute path of your config.
   In JSON on Windows, use forward slashes or double each backslash. A
   relative or missing path fails closed.
4. Use a model that supports tool calling, enable the `knolo` server for the
   chat, and approve each tool call when LM Studio asks.

`npx` and Node 20 or newer must be on the PATH that LM Studio uses.

## What the model can do

`knolo_search`, `knolo_get`, `knolo_verify` and `knolo_status`, all read-only.
Small local models often paraphrase loosely, so ask for the `imageId`,
`objectId` and `qr_` receipt id and check them against the tool result rather
than the model's summary. A receipt is an integrity check, not proof.

## What the test checks

```bash
node --test examples/lm-studio/smoke.mjs
```

It reads `mcp.json`, checks the entry is stdio only and pinned to this
checkout's `@knolo/mcp` version, then starts exactly the command and
environment the file declares (workspace build instead of `npx`) and drives it
like a host: initialize, list tools, search, read at the state root, verify,
and an unrelated query that returns nothing. A relative config path must stop
the server. It does not start LM Studio.
