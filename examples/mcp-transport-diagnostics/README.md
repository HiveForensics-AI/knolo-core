# MCP Transport Diagnostics

A Knowledge Pack for finding out why an MCP connection fails, and a small lab
that reproduces each failure on your machine.

An agent mounts the pack read-only and searches it with the error text it has
in front of it. The pack answers with the likely cause, the next check to run,
and the point at which to stop instead of working around the problem. It needs
no hosted service, no vector database, and no model API.

**Who it is for:** developers connecting MCP servers to Python, Node.js, or an
agent framework, and the agents that help them.

## What makes it different

The error texts were recorded, not remembered. `lab/` runs 36 cases, injected
faults plus healthy baselines, against real MCP clients and servers and stores
what the client saw. The smoke test runs them again and fails if a result
changes. It also fails if a document cites a case that does not exist, or if a
case has no document.

Some of the results are easy to miss without running them:

| Fault                                      | TypeScript SDK 2.3.1             | Python SDK 2.4.1                             |
| ------------------------------------------ | -------------------------------- | -------------------------------------------- |
| Server prints a full log line on stdout    | Connects                         | Connects                                     |
| Server prints text without a newline first | `Request timed out`              | Connects on 2025-11-25 instead of 2026-07-28 |
| Server only supports 2026-07-28            | Default client fails with -32022 | Default client connects                      |

## Pin

| Field     | Value                                                                     |
| --------- | ------------------------------------------------------------------------- |
| Image     | `pack/files.v5`                                                           |
| SHA-256   | `6b96a46519954f82acf5a11c25d17b059bf367301d5c43d6ae8aa6e33d7ffcaf`        |
| stateRoot | `sha256-60be982b6f38712487d75cbf9db9a01f97aab7a4e3f3f11d95f416bd7100a952` |
| Size      | 71,863 bytes, 47 chunks                                                   |
| License   | Apache-2.0                                                                |

`pack/pin.json` holds the same values.

## Contents

| Document                                                          | Covers                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| [`01-mcp-transports`](knowledge/01-mcp-transports.md)             | stdio, Streamable HTTP, framing, protocol eras, mismatches          |
| [`02-server-configuration`](knowledge/02-server-configuration.md) | Commands, absolute paths, environment variables, startup failures   |
| [`03-python-integration`](knowledge/03-python-integration.md)     | Python clients, two kinds of failure, async mistakes, offline tests |
| [`04-nodejs-integration`](knowledge/04-nodejs-integration.md)     | Node.js clients, version negotiation, stdout, process lifecycle     |
| [`05-image-verification`](knowledge/05-image-verification.md)     | SHA-256, `stateRoot`, pin mismatches, failing closed, receipts      |
| [`06-tool-troubleshooting`](knowledge/06-tool-troubleshooting.md) | The four Knolo tools, missing tools, arguments, access, audit       |
| [`07-diagnostic-playbooks`](knowledge/07-diagnostic-playbooks.md) | Nine step-by-step playbooks, each with a fail-closed condition      |

| Directory  | Holds                                                                         |
| ---------- | ----------------------------------------------------------------------------- |
| `pack/`    | The Knowledge Image, its policy, and its pin                                  |
| `lab/`     | Fault-injecting stdio and HTTP servers, and the cases that use them           |
| `python/`  | Fourteen stdio and tool cases through the Python client, and a search client  |
| `scripts/` | Build, receipt workflow, and smoke test                                       |
| `proof/`   | [Recorded output](proof/README.md): receipt, verification, citation, refusals |

## Quick start

You need Node.js 20 or newer. Run everything from the repository root.

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/mcp-transport-diagnostics/scripts/smoke.mjs
```

`npm ci` downloads packages. After that, the builds, the smoke test, and the
lab use no network beyond loopback.

## Verify the image

```bash
shasum -a 256 examples/mcp-transport-diagnostics/pack/files.v5
node packages/cli/bin/knolo.mjs verify examples/mcp-transport-diagnostics/pack/files.v5
```

Compare the digest and `stateRoot` with the pin above. On Linux use
`sha256sum`.

## Rebuild the image

```bash
node examples/mcp-transport-diagnostics/scripts/build.mjs
git diff --exit-code examples/mcp-transport-diagnostics/pack
```

The script runs `knolo-box init`, `build`, and `export --license Apache-2.0`
in an empty temporary home, so your own files cannot enter the image. The same
documents give the same bytes. The second command prints nothing when they
match. To build elsewhere, pass a directory.

## Mount it over MCP

Write a config with absolute paths. This creates one in the current directory:

```bash
PACK="$PWD/examples/mcp-transport-diagnostics/pack"
mkdir -p receipts
cat > knolo-mcp.json <<JSON
{
  "agentId": "transport-triage",
  "auditDir": "$PWD/receipts",
  "mounts": [
    {
      "id": "mcp-transport-diagnostics",
      "path": "$PACK/files.v5",
      "sha256": "6b96a46519954f82acf5a11c25d17b059bf367301d5c43d6ae8aa6e33d7ffcaf",
      "stateRoot": "sha256-60be982b6f38712487d75cbf9db9a01f97aab7a4e3f3f11d95f416bd7100a952",
      "policyPath": "$PACK/policy.json",
      "agents": ["transport-triage"],
      "principal": "box:reader"
    }
  ]
}
JSON
```

Then point an MCP client at the server:

```json
{
  "mcpServers": {
    "mcp-transport-diagnostics": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

The server is read-only and speaks stdio. It checks both pins before it
accepts a connection.

## Search and retrieve

Agents call `knolo_search`, then `knolo_get` for the full passage. From Python
3.11 or newer:

```bash
python3 -m venv .venv
.venv/bin/pip install -r examples/mcp-transport-diagnostics/python/requirements.txt
.venv/bin/python examples/mcp-transport-diagnostics/python/search.py \
  "$PWD/knolo-mcp.json" "spawn ENOENT"
```

Search matches whole words, not meaning. Paste a short piece of the error
text. Useful queries: `Connection closed`, `HeaderMismatch`,
`silent downgrade`, `AUDIT_UNAVAILABLE`.

## Export, verify, and cite a receipt

Every search leaves a receipt in `auditDir`, named after the `receiptId` in the
result. Use that id here:

```bash
RECEIPT=$(basename "$(ls -t receipts/qr_*.json | head -n 1)" .json)
IMAGE=examples/mcp-transport-diagnostics/pack/files.v5
node packages/cli/bin/knolo.mjs receipt export "$RECEIPT" \
  --config knolo-mcp.json --redact --out search.receipt.json
node packages/cli/bin/knolo.mjs receipt verify search.receipt.json --pack "$IMAGE"
node packages/cli/bin/knolo.mjs receipt cite search.receipt.json --pack "$IMAGE"
```

To check the committed receipt instead, use
`examples/mcp-transport-diagnostics/proof/receipts/search.receipt.json`.

A receipt verifies integrity and retrieval provenance. It does not establish that a claim is true.

## Run the lab

```bash
node examples/mcp-transport-diagnostics/lab/run.mjs
node examples/mcp-transport-diagnostics/lab/run.mjs stdio-stdout-fragment
.venv/bin/python examples/mcp-transport-diagnostics/python/observe.py
```

Naming a case prints its result. To include the Python cases in the smoke
test, set `MCP_LAB_PYTHON=.venv/bin/python`.

## What the smoke test covers

- The image rebuilds to the same bytes, matches its pin, and verifies.
- Eight typical queries return the right document in the first three hits.
- A new receipt is created, exported, verified, and cited. The committed one still verifies.
- A changed image, a wrong digest, and an edited query are refused.
- A server whose image is swapped while it runs stops answering.
- An unusable audit directory blocks search until it is repaired.
- All 36 recorded cases behave as documented.

## Updating the pack

After editing `knowledge/`, run `scripts/build.mjs`, then
`scripts/prove.mjs --write`, and copy the new pin into this file. After an SDK
upgrade, run `lab/run.mjs`, correct the documents if a result changed, and
record it with `--write`.

## Limitations

- Results are tied to the SDK versions in `proof/observations*.json`. Other
  versions and other SDKs can word errors differently.
- Desktop applications, OAuth, and remote deployments behind real proxies are
  not reproduced here.
- The pack covers diagnosis, not MCP security hardening.
- Search is lexical. A synonym that is not in the text finds nothing.
- Tested on macOS with Node.js 20.20 and 26.8 and Python 3.11. The lab avoids
  platform-specific tricks, but it has not been run on Windows or Linux.

## License

Apache-2.0. See [LICENSE](LICENSE). The documents are original text; they link
to the official documentation they refer to. The image contains only the files
in `knowledge/`, and the export scan reported no findings.
