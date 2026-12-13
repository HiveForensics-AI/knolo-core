# Search a pinned Knowledge Image from Goose

Use [config.yaml](config.yaml) to launch Knolo as a local stdio extension
in Goose CLI or Desktop. This example passes the path in `envs`. The
[Goose integration guide](../../docs/integrations/goose.md) uses the
equivalent `--config` argument. Choose one registration.

## Prepare a mount

Make Node.js 20+ and `npx` available on the PATH seen by Goose. Desktop
may have a different PATH from your shell. The first `npx` launch can
download the package. Knolo needs no port or model credentials.

Create a writable audit directory outside the checkout. Save this as
`knolo-mcp.json` with absolute paths to that directory, the
[Glama demo](../glama/README.md) and its policy. Check the
[demo pins](../glama/pins.json) before starting.

```json
{
  "agentId": "goose",
  "auditDir": "/work/knolo-audit",
  "mounts": [
    {
      "id": "demo",
      "path": "/work/knolo-core/examples/glama/demo.v5",
      "sha256": "69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558",
      "stateRoot": "sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e",
      "policyPath": "/work/knolo-core/examples/glama/policy.json",
      "agents": ["goose"],
      "principal": "mcp:reader"
    }
  ]
}
```

## Register the extension

Close Goose before editing its [configuration file](https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/config-files.md).
The default path is `~/.config/goose/config.yaml` on macOS and Linux
and `%APPDATA%\Block\goose\config\config.yaml` on Windows. If `extensions`
already exists, merge just the `knolo` entry under it. Preserve your provider
and other extensions.

```yaml
extensions:
  knolo:
    type: stdio
    name: knolo
    cmd: npx
    args: ['-y', '@knolo/mcp@0.2.4']
    envs:
      KNOLO_MCP_CONFIG: /absolute/knolo-mcp.json
    enabled: true
```

Replace the placeholder in the installed copy. Use an absolute path such
as `/opt/knolo/knolo-mcp.json` on macOS or Linux. On Windows use forward
slashes in JSON and YAML, for example `'C:/Dev Tools/knolo-mcp.json'` in
YAML. Avoid shell expansion such as `~` in these values.

Start `goose session` in the CLI or reopen Desktop, check that Knolo is
enabled in Extensions and start a fresh conversation. With your usual Goose
provider configured, try this prompt.

> Run knolo_status and show the demo state root. Search demo for "refunds"
> with knolo_search. Retrieve the first hit with knolo_get using its image ID,
> object ID and state root. Run knolo_verify on demo and report the receipt ID.

Check for the corresponding `qr_*.json` under `auditDir`. If startup fails,
compare both pins and confirm Goose can launch `npx`. If search fails with
`AUDIT_UNAVAILABLE`, check directory permissions. See the
[MCP server README](../../packages/mcp/README.md) for more mount options.

## Run offline

From the repository root with workspace dependencies already installed, run

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/goose/smoke.mjs
```

[smoke.mjs](smoke.mjs) checks the shipped YAML layout and rejects malformed
or altered copies. It replaces `npx -y @knolo/mcp@0.2.4` with the local
workspace executable and supplies a temporary JSON path through the parsed
`envs` mapping. Set `KNOLO_REPO_ROOT` to a built checkout if running an
external copy. The test needs neither Goose nor a network connection.

The test creates a two-note V5 image, policy, pins and audit directory.
It completes the MCP handshake, checks the four tool annotations, reads a
search hit back and checks the caller in the saved receipt. It also tests
startup failures, changes the mounted bytes mid-session, restores them,
then exports the receipt with `--redact` and runs `receipt verify` and
`receipt cite`. It removes the temporary directory even on failure.

```text
Goose | @knolo/mcp@0.2.4 | stdio | KNOLO_MCP_CONFIG
PASS rejected 13 mutated YAML fixtures
PASS read-only tools: knolo_get, knolo_search, knolo_status, knolo_verify
PASS startup rejected relative, missing and invalid configs and both wrong pins
PASS live image change rejected, original image restored
PASS redacted receipt verified and cited, edited query rejected by both
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

[Apache-2.0](../../LICENSE)
