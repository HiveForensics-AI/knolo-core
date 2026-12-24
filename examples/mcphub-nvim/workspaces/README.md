# Check two independent Knolo workspaces in MCPHub.nvim

Two clubs both call their handbook `schedule`. A copied server entry can send a question about Club B to Club A. Even a correct path can point at the wrong handbook if someone replaced the file after validation. Listing the same four tools in each project cannot detect either mistake.

Use `pair` to check two projects that must have **disjoint** visible images. It compares each project's MCPHub setting to its trusted Knolo config, rejects shared state roots even under different names, then calls each server over local stdio. For every agent-visible mount, `knolo_status` must return exactly the expected image ID and root with status `ready`. The expected roots come from a snapshot taken before either process starts. Missing, extra or duplicate mounts fail the check.

## Reproduce the tests

From the repository root, run the dependency-free suite with Node 20+:

```sh
DIR=examples/mcphub-nvim/workspaces
node --test "$DIR/smoke.test.mjs"
```

The offline suite uses a synthetic stdio peer. To test published Knolo packages instead, install them in a separate trusted npm prefix. Only the install step needs registry access.

```sh
PREFIX="$HOME/.local/knolo-neovim"
npm install --prefix "$PREFIX" --ignore-scripts --save-exact @knolo/mcp@0.2.6 @knolo/core@6.2.7
node "$DIR/live.mjs" "$PREFIX"
```

The live test builds two temporary V5 images. It swaps config contents *without changing the command, file path or mount ID*. The server can still start, but its reported root now differs from the snapshot. The test also damages the first image and verifies that the second still responds. It cleans up its fixtures. Neither test starts the editor or sends a query to a model.

## Set up two projects

1. Enable [MCPHub.nvim workspaces](https://ravitemer.github.io/mcphub.nvim/workspace.html) with MCP Hub 5.1.0+ for tool filtering. Keep global auto-approval off.
2. Prepare two trusted static [Knolo configs](https://github.com/HiveForensics-AI/knolo-core/blob/main/packages/mcp/README.md#config) outside the projects, each with a pinned local image, matching policy, allowed agent and writable audit directory. This example excludes automatic rebuild hooks.
3. Set the paths below. Render both server entries independently.

```sh
PKG="$PREFIX/node_modules/@knolo/mcp"
A="$HOME/.config/knolo/club-a.json"
B="$HOME/.config/knolo/club-b.json"
HOST_A=/absolute/club-a/.mcphub/servers.json
HOST_B=/absolute/club-b/.mcphub/servers.json
node "$DIR/workspace.mjs" render "$PKG" "$A"
node "$DIR/workspace.mjs" render "$PKG" "$B"
```

Copy each printed `mcpServers.knolo_workspace` entry into its corresponding project file, preserving other entries. For a new file copy the whole object. Keep it local because paths are machine-specific. Avoid duplicate keys. The script refuses a competing top-level `servers` map, which has [precedence in MCPHub](https://ravitemer.github.io/mcphub.nvim/mcp/servers_json.html), and literal paths containing dollar signs that may be expanded. It never writes editor settings.

```sh
node "$DIR/workspace.mjs" pair "$PKG" "$A" "$HOST_A" "$B" "$HOST_B"
```

If both projects intentionally share an image, use independent checks instead. For example, run `node "$DIR/workspace.mjs" check "$PKG" "$A" "$HOST_A"` for Club A. This skips only the cross-project comparison.

Open each project in Neovim, review its config, then inspect `:MCPHub`. Check that only `knolo_search`, `knolo_get`, `knolo_verify` and `knolo_status` are enabled on `knolo_workspace`. Confirm the editor reports the corresponding mount after switching projects. Keep object IDs and receipts when citing retrieved evidence.

## Limits

The check launches a trusted local installation using reconstructed arguments. It never executes commands read from editor settings. A name and version check cannot authenticate a package. Both configs must be trusted independently: replacing both sources of truth before the check can defeat the comparison. The probe requests MCP 2025-06-18, expects the four tools on the first list page, and reads structured status without logging its contents. It does not verify the editor's active workspace, global overrides, freshness, search permissions or factual accuracy.
