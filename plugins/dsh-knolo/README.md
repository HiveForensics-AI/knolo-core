# dsh-knolo

Native, read-only [Knolo](https://github.com/HiveForensics-AI/knolo-core) tools for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness). This is an independent community integration, not an official DSH or Knolo plugin.

It complements the configuration-only MCP route by registering five tools directly in DSH and adding a host-native portable receipt citation operation. It does not call a model, open a network listener, or upload knowledge.

## Requirements

- DSH `>=0.3.0-rc.5 <0.4.0` with the Host `tools` service.
- Node.js 20 or newer.
- An existing Knolo MCP JSON configuration and a pinned local Knowledge Image V5 file for search/read/verify. Receipt citation only needs the bundle and image files.
- Install the plugin's two runtime dependencies (`@knolo/mcp` and `@knolo/tools`). DSH supplies the peer `@deepseek-ai/dsh-tools` in its profile.

Tested locally with DSH `0.3.0-rc.5`, Node.js `24.24.0`, `@knolo/mcp` `0.2.6`, and `@knolo/tools` `0.2.5` on Windows. Other DSH versions and platforms are not claimed as tested.

## Install

From a checkout of this repository, install the local bundle directory with DSH's plugin command:

```sh
dsh plugin --profile web add /absolute/path/to/knolo-core/plugins/dsh-knolo
```

For development inside the plugin directory:

```sh
npm install --omit=peer
npm test
```

`npm test` exercises the pure runtime against the repository's fixtures. `npm run test:host` additionally loads the real DSH tool definitions and requires the DSH peer package to be resolvable. No npm publication is required for a local DSH install.

## Configuration

The bundle inserts the `dsh-knolo` row with an empty config. Point it at the absolute path of an existing Knolo MCP config in either of these ways:

1. Set `configPath` in that DSH plugin row, for example `configPath: /absolute/path/to/knolo-mcp.json`; or
2. Leave the row config empty and export `KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json` in the DSH process environment.

An explicit `configPath` wins over the environment variable. The service is created lazily on the first service-backed tool call, so a missing or malformed config produces a clear tool error instead of preventing DSH from activating. Fix the file and call again to retry. Config changes are not hot-reloaded; recompose or restart DSH after changing the file.

The adapter reads standard Knolo MCP config fields: `agentId`, optional `sessionId`, `grokHome`, `auditDir`, `max*` limits, and `mounts` with their pins, policies, allowed agents, principal, optional kite marker, and optional source metadata. Search and read calls use the configured `agentId`/`sessionId` as the Knolo caller. Configure `agentId` to an identity listed in the mount's `agents` array and keep the matching read/query policy grants.

MCP-only `autoRebuild` commands and KAR `kar` mounts are not implemented by this adapter. A config containing either is rejected explicitly rather than silently ignored.

## Tools

| Tool | Purpose |
| --- | --- |
| `knolo_status` | Show caller-visible verified mounts and optional source freshness. |
| `knolo_search` | Search authorized local images. Accepts `query`, optional `imageIds`, and optional `limit`; returns bounded excerpts, object IDs, roots, and receipt IDs. |
| `knolo_get` | Read an authorized object by `imageId`, `objectId`, `stateRoot`, and optional `start`/`end` byte offsets. |
| `knolo_verify` | Re-read and verify image bytes and V5 roots for all visible mounts or one optional `imageId`. |
| `knolo_receipt_cite` | Verify a portable receipt bundle JSON file against its pinned local image file. Accepts absolute `bundlePath` and `imagePath` and returns `{ report, answer }`. |

All tools are read-only. `knolo_search` writes Knolo's local audit/receipt records to the configured `auditDir`, as the Knolo service normally does. No tool reads DSH credentials, sends email, executes shell commands, or makes outbound network requests.

### Portable receipt citation

`knolo_receipt_cite` loads the bundle and image from local disk and calls `@knolo/tools`' `citeReceiptBundle`. The returned `answer` has the `knolo-verified-answer-v1` shape, including the exact SHA-256 of the raw bundle bytes and the pinned image byte hash and state root. Changing the bundle JSON, image bytes, or raw-byte binding makes verification fail. The pure citation operation does not require a Knolo service config.

The operation enforces a 16 MiB bundle limit and a 250 MiB image limit before reading. Both paths must be absolute regular files. The check establishes cryptographic integrity and pin consistency only: it does **not** establish that the underlying claim is true, the publisher is trustworthy, or the receipt is complete. `redacted` only removes caller metadata; a bundle can still contain sensitive query text, so inspect before sharing it.

## Verification and limitations

- `test/runtime.test.mjs` covers lazy config loading, env fallback, status, search, get, image verification, a pinned-root rejection, successful portable receipt citation, tampered-image rejection, and modified-bundle rejection using the repository's `examples/glama` and `examples/windows-node-ci-pack/verification` fixtures.
- `test/host.test.mjs` loads `index.js` through real DSH `defineTool`, registers all five tools through a minimal Host context, and executes representative tools. It does not start the Web UI or call a language model.
- This integration is not a security audit. Knolo's policies, image parser, and audit behavior are owned by Knolo; DSH's tool sandbox and permissions are owned by DSH. Only mounts and actions allowed by the supplied config and policy are exposed.
- Only the five tools above are exposed. KAR graph, kite-specific, and auto-rebuild workflows are out of scope.

Licensed under Apache-2.0, matching the repository's license.
