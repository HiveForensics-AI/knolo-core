# Connect a local Knolo image to NullClaw

[NullClaw](https://github.com/nullclaw/nullclaw#readme) takes its MCP
servers from `mcp_servers`. Generate just the Knolo entry with the absolute
paths on the machine where it will run. The generator uses the same config
loader as the server. It does not read or change your NullClaw settings.

## Prepare the fragment

Use Node 24.16 or newer for the workspace. From the repository root, install
dependencies and build the local server once.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
```

Start with a [Knolo mount config](../../packages/mcp/README.md#config) whose
image, policy and pins you trust. Review any autoRebuild hook before starting
the server. To use an existing config, replace the sample path below.

```sh
node examples/nullclaw/fragment.mjs "/opt/field guides/knolo-mcp.json"
```

The generator checks that at least one mount allows the configured agent,
checks the image size and policy file, then streams every image and compares
its bytes to its configured SHA-256. A mismatch stops the command before it
writes any JSON to stdout. Recover the expected image or independently check
the replacement before updating its pins. Knolo checks the actual image
format, state root and policies when the server starts.

## Connect

1. Copy the generated **knolo** entry into the existing **mcp_servers**
   object in `~/.nullclaw/config.json`. Add the top-level property if absent.
   Keep other servers and settings. Review any existing entry before replacing
   it. Leave spaces and dollar signs inside the JSON strings as printed.
2. Run `nullclaw mcp info knolo --json`. Look for stdio, three arguments and
   a tool count of four for a basic image. A null count does not confirm
   discovery. Additional KAR or KITE mounts can expose more tools.
3. Restart the host. The [NullClaw tool prefix](https://github.com/nullclaw/nullclaw/blob/5f1cade05c19b6ecdfb9565ae3305e892e484da9/src/mcp.zig#L618)
   makes the server's `knolo_status` appear as `mcp_knolo_knolo_status`.
   Check the mount's state root and try `mcp_knolo_knolo_search` with a
   distinctive phrase. Use synthetic content if a remote model is involved.
4. Regenerate the fragment after moving Node, the checkout or the config.
   To disconnect, remove only the knolo entry and restart the host.

## Test without an account or model

```sh
node --test examples/nullclaw/smoke.test.mjs examples/nullclaw/stdio.test.mjs
```

The tests exercise paths containing spaces and a dollar sign, rejected
configs and changed images. A small stdio client mirrors [NullClaw's handshake](https://github.com/nullclaw/nullclaw/blob/5f1cade05c19b6ecdfb9565ae3305e892e484da9/src/mcp.zig#L64-L106)
against the built server. It loads a temporary shuttle timetable, searches
for the violet shuttle, retrieves the matching text, verifies the image and
checks the caller on the search receipt.

To exercise discovery with a trusted NullClaw binary on Linux or macOS,
set its absolute path in the same command. This optional case writes the
fragment into a temporary home and expects four tools. Tested on Linux with
NullClaw v2026.5.29 and @knolo/mcp 0.2.7.

```sh
NULLCLAW_BIN="$(command -v nullclaw)" node --test examples/nullclaw/stdio.test.mjs
```
