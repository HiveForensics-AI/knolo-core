# Install Knolo from an MCPB bundle

The MCPB build packages the local `@knolo/mcp` server, its JavaScript
dependencies, the Apache-2.0 license, and dependency notices into one archive.
The installed server needs Node 20 or newer and your local Knolo config. It
does not run npm, download packages, or contact a registry during startup or
queries. A host may supply Node itself; otherwise install it separately.

An image, policy, config, audit records, and credentials are never included in
the bundle. Prepare and pin your own image using the
[MCP configuration instructions](../../packages/mcp/README.md). Query tools
remain read-only. Receipts are written to your configured audit directory.
An explicitly configured `autoRebuild` hook retains its existing behavior.

## Build and verify

From a repository checkout:

```sh
npm ci
npm run bundle:mcpb --workspace @knolo/mcp
npm run smoke:mcpb --workspace @knolo/mcp
```

The build reads the version from `packages/mcp/package.json` and requires it
to match `server.json`. For version `0.2.5`, it writes:

```text
build/mcpb/knolo-mcp-0.2.5.mcpb
build/mcpb/knolo-mcp-0.2.5.mcpb.sha256
```

The ZIP file uses the MCPB 0.3 manifest schema, fixed timestamps and
permissions, sorted entries, and pinned build tools. It contains the bundled
server plus local modules for lazy-loaded KITE and Box source-freshness
support. The Box module contains source inspection helpers; it does not
install the Box CLI. The manifest, license, dependency inventory, and
redistribution notices are also included. Build tools and development packages
are excluded. The smoke test extracts the archive into a temporary directory
outside the checkout, disables network access in the server, lists the four
core tools and the two opted-in KITE tools, searches and reads a pinned
fixture, and verifies its receipt. It also evaluates and verifies a KITE
certificate and detects a changed local source through the Box helper.
Missing, unresolved, malformed, and mismatched configurations must fail before
MCP starts. Tests also cover spaces and non-ASCII characters in install paths.

The SHA-256 file detects changed download bytes. It is not a signature or
independent proof of who published the archive. Download the archive and its
checksum from the same trusted release, then compare the computed digest.
On Linux:

```sh
sha256sum -c knolo-mcp-0.2.5.mcpb.sha256
```

On macOS:

```sh
shasum -a 256 -c knolo-mcp-0.2.5.mcpb.sha256
```

On Windows PowerShell:

```powershell
$expectedDigest = (Get-Content ./knolo-mcp-0.2.5.mcpb.sha256).Split(' ')[0]
$actualDigest = (Get-FileHash ./knolo-mcp-0.2.5.mcpb -Algorithm SHA256).Hash
if ($actualDigest -ne $expectedDigest) { throw 'MCPB checksum mismatch' }
```

## Cherry Studio

Cherry Studio supports
[Import MCPB Bundle](https://cherryai.com/docs/en/advanced-basic/extensions/mcp/).
The instructions below follow the v2.2.8 import implementation. That release
imports the archive but does not present a complete form for the manifest's
`user_config` values. The local config path therefore needs one setup step.

1. Open **Settings → MCP → MCP Servers → Add → Import MCPB Bundle**.
2. Select the verified `knolo-mcp-<version>.mcpb` archive.
3. Open the imported Knolo server's settings. Set the `KNOLO_MCP_CONFIG`
   environment variable to the absolute path of your `knolo-mcp.json`.
   Replace the literal `${user_config.config_path}` placeholder. Keep the
   extracted JavaScript entry point in the command arguments.
4. Enable or restart the server. If `node` is unavailable to the application,
   set its command to the absolute path of a Node 20 or newer executable.
5. Confirm `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`
   appear, then bind the server to the intended Agent.

For example, the environment setting is:

```text
KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json
```

On Windows use an absolute Windows path such as
`C:\Users\you\knolo\knolo-mcp.json`. Paths are environment values, so do not
add shell quoting around them in the host's environment editor. A missing
config, a remaining placeholder, an invalid image pin, or an inaccessible
policy prevents the server from starting.

Automated CI exercises the extracted server on Linux, Windows, and macOS.
It does not drive Cherry Studio's desktop UI. For a manual host check, import
the artifact, set a real config, list the tools, run a search, and check the
recorded receipt. Record the host version and result on the PR or release.
Do not claim desktop import validation from the protocol smoke alone.

Hosts that implement the complete MCPB `user_config` flow can request the
config file through the manifest's required file picker. No change to
Knolo's configuration or policy semantics is needed.

## Releases

The [MCPB workflow](../../.github/workflows/mcpb.yml) builds and tests the
archive on Linux, Windows, and macOS. It uploads each platform's artifact and
requires their archive bytes to match. Run it manually with
`workflow_dispatch` to obtain a candidate without publishing a release.

For a distribution release:

1. Publish the intended `@knolo/core`, `@knolo/tools`, `@knolo/box`, and `@knolo/mcp` versions
   through the existing package release process.
2. Create a GitHub release at the matching source commit, using the tag
   `mcp-v<version>` where `<version>` is `packages/mcp/package.json`'s version.
3. Publish the release. After the build, smoke, and reproducibility jobs pass,
   the release job downloads the matching npm packages and compares their
   runtime files with the checkout. A missing version or different runtime
   stops attachment.
4. The workflow attaches the tested Ubuntu archive and its SHA-256 file. It
   does not overwrite existing release assets. Inspect the job result before
   announcing a download.

Other release tag prefixes do not trigger an MCPB distribution. Package
versions are unchanged by this feature. A development artifact has the
checkout's package version and can contain unreleased source; only the release
job performs the npm runtime comparison. Marketplace listing submission is a
separate maintainer action described in the
[Cherry Studio listing notes](../../packages/mcp/listings/cherry-studio/README.md).
