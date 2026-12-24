# nanobot

[HKUDS nanobot](https://github.com/HKUDS/nanobot/tree/v0.5.1) can attach
Knolo as a local stdio MCP server, so an agent can search existing pinned
knowledge without delegating retrieval or model inference to an external
service. The integration is tested against `nanobot-ai==0.5.1` and uses the
published `@knolo/mcp@0.2.6` for installation.

Install nanobot in its own Python environment and prepare a pinned knowledge
image and MCP configuration using the [server guide](../../packages/mcp/README.md).
Merge the following entry under the existing `tools.mcpServers` mapping in
nanobot's `~/.nanobot/config.json`; preserve existing server settings.

```json
{
  "tools": {
    "mcpServers": {
      "knolo": {
        "type": "stdio",
        "command": "npx",
        "args": [
          "-y",
          "@knolo/mcp@0.2.6",
          "--config",
          "/absolute/knolo-mcp.json"
        ],
        "enabledTools": [
          "knolo_search",
          "knolo_get",
          "knolo_verify",
          "knolo_status"
        ],
        "toolTimeout": 30
      }
    }
  }
}
```

The npm launcher may fetch the pinned package on the first run. To avoid that
at runtime, install the package locally and use the absolute path to
`knolo-mcp` as the command with arguments `["--config", "/absolute/knolo-mcp.json"]`.
Restart nanobot after changing its configuration. See nanobot's
[official MCP configuration guide](https://github.com/HKUDS/nanobot/blob/v0.5.1/docs/guides/configure-mcp-tools.md)
for its host settings.

The agent sees these tool names (nanobot adds its own server prefix):

- `mcp_knolo_knolo_search`: find evidence and write a query receipt.
- `mcp_knolo_knolo_get`: retrieve the object using its `imageId`, `objectId`, and `stateRoot`.
- `mcp_knolo_knolo_verify`: verify the installed mount matches its configured pins.
- `mcp_knolo_knolo_status`: inspect mount status.

The example deliberately allowlists only these four tools. Caller identity,
mounts, policy principal, and audit paths are set in Knolo's configuration;
tool arguments cannot change the caller. A search requires a writable audit
directory, returns query receipts, and fails closed if that storage is unavailable.
Keep receipts in a protected local directory: they may contain query text and
source identifiers. nanobot's optional model, channels, and other tools have
their own network and privacy behavior; this integration doesn't change them.

Run the [native offline smoke](../../examples/nanobot/README.md) to check the
registry, retrieval, persisted receipt and CLI replay without a provider or
model key. Receipt verification establishes integrity against a pinned image
and authorization policy; it does not prove a source claim is factually true.
