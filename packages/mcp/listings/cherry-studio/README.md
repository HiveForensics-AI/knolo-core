# Cherry Studio MCPB distribution

This kit covers the `.mcpb` distribution path requested in
[issue #817](https://github.com/HiveForensics-AI/knolo-core/issues/817).
[PR #810](https://github.com/HiveForensics-AI/knolo-core/pull/810) separately
covers JSON configuration. The bundle build and these instructions do not
copy or replace that example.

Use the following metadata when preparing a listing:

| Field            | Value                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------- |
| Name             | Knolo                                                                                  |
| Package          | `@knolo/mcp`                                                                           |
| Description      | Local, pinned Knowledge Images with policy-aware search and verifiable query receipts. |
| Transport        | Local stdio                                                                            |
| Runtime          | Node 20 or newer                                                                       |
| Required setting | `KNOLO_MCP_CONFIG`, an absolute local config JSON path                                 |
| API key          | None                                                                                   |
| License          | Apache-2.0                                                                             |
| Source           | https://github.com/HiveForensics-AI/knolo-core/tree/main/packages/mcp                  |
| Download         | A tested `knolo-mcp-<version>.mcpb` asset from the matching `mcp-v<version>` release   |
| Checksum         | The release's matching `.mcpb.sha256` asset                                            |

Follow the [build, installation, and release guide](../../../../docs/integrations/mcpb.md).
Check the current Cherry Studio marketplace requirements before submission.
The local import feature does not establish that a central marketplace has
accepted the bundle or that a public listing exists.

A maintainer submits the listing manually through the marketplace's current
submission process. Include a real release download, checksum, supported host
version, local config instructions, and recorded tool-list/search validation.
Do not submit a placeholder release URL or claim automatic configuration in
a host that does not support it. CI does not create marketplace accounts,
submit listings, or publish a GitHub release.
