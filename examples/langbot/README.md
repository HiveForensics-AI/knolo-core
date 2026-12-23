# langbot

One stdio command reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6` in [LangBot](https://github.com/RockChinQ/LangBot). Knolo's server speaks stdio only and does not call a model or read a model API key. A bot reply belongs to LangBot and its configured model.

LangBot supports local stdio MCP through **Box Runtime** (a sandboxed session/workspace). It does **not** run a bare host process. This example's config and linter are modeled on LangBot master at commit `31bcd673` ([MCP docs](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/docs/en/usage/mcp/readme.mdx), [`mcp_stdio.py`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/provider/tools/loaders/mcp_stdio.py#L79), [`box/workspace.py`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/box/workspace.py#L218)).

The offline unit tests and smoke do not start LangBot or Box. Unit tests verify the LangBot API payload shape, path-rewriting model, and container-path rules; the stdio smoke runs the Knolo server with the MCP Python SDK the same way a Box process would run `command` + `args` and checks a search plus its written receipt.

The fixture in the smoke has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Prerequisites in LangBot

1. **Box Runtime up** — LangBot's stdio mode runs only when Box Runtime is available. Confirm Box is running in your deployment before adding the server.
2. **Stdio policy enabled** — LangBot allows stdio by default, but an instance admin can set `mcp.stdio.enabled: false` (or env `MCP__STDIO__ENABLED=false`), which fails closed with `mcp_stdio_disabled` ([`mcp_policy.py`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/provider/tools/loaders/mcp_policy.py#L19)).
3. **Mount root allowlist** — `box.host_path` must lie inside `box.local.allowed_mount_roots` (documented in LangBot's MCP table). Pick a host directory your Box policy allows.
4. **Pipeline binding + tool-use model** — after adding the server, enable it in the pipeline's extension config (all MCP servers, or bind the server's UUID) and use LangBot's built-in Agent with a model that has tool use enabled. External runners (Dify/n8n/Coze etc.) use their own tools.

## Prepare the host folder (`host_path`)

`host_path` is mounted/staged into the Box workspace at **`/workspace`** (`workdir` default `/workspace`, `mount_path` default `/workspace` in [`workspace.py`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/box/workspace.py#L218)).

Create one folder on the host, e.g. `/srv/knolo-pack`, and put these four items inside it:

- `knolo-mcp.json` — example in `server.companion_knolo_mcp_config()` (or a `knolo mount add` config rewritten to container paths — see below)
- `demo.v5` — copy of `examples/glama/demo.v5` from this repo (or your own pinned `.v5` file; keep `knolo-mcp.json` pins matching it)
- `policy.json` — copy of `examples/glama/policy.json` (or your mount's policy file)
- `audit/` — empty, writable directory (`mkdir -p /srv/knolo-pack/audit`) where Knolo writes `qr_*.json` receipts

### Why paths inside `knolo-mcp.json` must use `/workspace/...`

LangBot rewrites host paths in `extra_args.args` that fall under `box.host_path` to container paths under `/workspace` ([`rewrite_mounted_path`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/box/workspace.py#L26)). So `--config /srv/knolo-pack/knolo-mcp.json` becomes `/workspace/knolo-mcp.json`.

**LangBot does not rewrite strings inside `knolo-mcp.json`.** `@knolo/mcp` reads `path` and `policyPath` and `auditDir` from that JSON file itself, inside the container. If those still say `/srv/knolo-pack/demo.v5` (a host path), they do not exist inside the Box container and the mount fails pin/policy loading. `server.companion_knolo_mcp_config()` emits `/workspace/demo.v5`, `/workspace/policy.json`, and `/workspace/audit` so all three resolve inside the container:

```json
{
  "agentId": "langbot-agent",
  "auditDir": "/workspace/audit",
  "mounts": [
    {
      "id": "glama-demo",
      "path": "/workspace/demo.v5",
      "sha256": "69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558",
      "stateRoot": "sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e",
      "policyPath": "/workspace/policy.json",
      "agents": ["langbot-agent"],
      "principal": "mcp:reader"
    }
  ]
}
```

If you use your own pack instead of `examples/glama`, replace `sha256`, `stateRoot`, and the filenames to match your image's pin.

## Register in WebUI

Per LangBot's [MCP documentation](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/docs/en/usage/mcp/readme.mdx):

1. Open `Plugin Management` → `MCP Management` → `Add` → `Add MCP Server`, choose **Local (stdio)**.
2. Enter the launch `command` and each argument **separately** (`npx` and args list — LangBot's own testing guide warns not to paste `npx -y ...` as one command string).
   - Command: `npx`
   - Args: `-y`, `@knolo/mcp@0.2.6`, `--config`, `/srv/knolo-pack/knolo-mcp.json` (host path here is fine — LangBot rewrites it to `/workspace/knolo-mcp.json`)
   - `extra_args.box` overrides: `image: "node:22-slim"`, `network: "on"`, `host_path: "/srv/knolo-pack"`, `host_path_mode: "rw"`, `startup_timeout_sec: 300`, `memory_mb: 1536`.
3. Click `Test`, then `Submit`. Toggle the card switch on to connect, and bind the server in the pipeline's MCP extension setting.

### Three `box` settings that make or break Knolo

- **`host_path_mode: "rw"` (not default `"ro"`)** — LangBot's `MCPServerBoxConfig` defaults `host_path_mode` to `"ro"` and `startup_timeout_sec` to `300` ([`mcp_stdio.py`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/provider/tools/loaders/mcp_stdio.py#L79)). With `"ro"`, `auditDir` under the mounted workspace is not writable and Knolo returns `AUDIT_UNAVAILABLE` (no hits). Our example sets `"rw"`; `server.validate_server_config` rejects `"ro"` for this layout.
- **`image: "node:22-slim"` and `network: "on"`** — Box's Python-oriented default image may not ship `npx`. Selecting a Node 22 image provides `node` and `npx`, and `network: "on"` allows the first `npx -y @knolo/mcp@0.2.6` fetch from npm (or pre-bake `@knolo/mcp@0.2.6` into a custom image and set `network` per your policy). If your image already has Node, adjust `image` accordingly.
- **`memory_mb: 1536`** — LangBot's source explicitly notes Node.js runtimes (`npx`/`bunx`) reserve large virtual address space and load WASM (`llhttp`) modules, and sets a hard floor of 1536 MB to prevent OOM kills (exit 137) ([source comment](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/src/langbot/pkg/provider/tools/loaders/mcp_stdio.py#L225)). Do not set a small cap like 512 MB.

## Optional API registration (authenticated)

LangBot's WebUI uses `POST /api/v1/mcp/servers` with a Bearer token and `X-Workspace-Id` (see LangBot's [`mcp-stdio-register.mjs`](https://github.com/RockChinQ/LangBot/blob/31bcd673e77598fb8779bfa2830f78d99c15881f/skills/scripts/e2e/mcp-stdio-register.mjs)). `server.json` is the exact JSON body for `POST /api/v1/mcp/servers` (and `PUT /api/v1/mcp/servers/knolo` to update):

```bash
curl -sS -X POST "http://127.0.0.1:5300/api/v1/mcp/servers"   -H "Authorization: Bearer <your-webui-token>"   -H "X-Workspace-Id: <workspace-uuid>"   -H "Content-Type: application/json"   --data-binary @examples/langbot/server.json
```

Replace `/srv/knolo-pack` in `server.json` with your real host directory first. Diagnostic endpoints after saving: `GET /api/v1/mcp/servers/knolo` (`data.server.runtime_info.status` should reach `connected`, with `tools` listed) and `GET /api/v1/tools`. Pipeline extension binding references the server's **UUID**, not its display name.

## Run the offline unit tests (standard library only)

No packages to install:

```bash
python examples/langbot/test_config.py
```

8 tests pass (payload pin parity, repo `examples/glama/pins.json` parity, `/workspace` path-rewrite boundaries, container-path rules, `ro` audit rejection, low-memory rejection, and `args`/`--config` validation).

## Run the offline stdio smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` built. Python 3.10+:

```bash
python -m pip install -r examples/langbot/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/langbot/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. The smoke verifies `server.json` pin parity, starts `packages/mcp/bin/knolo-mcp.mjs` via Node (or published `npx -y @knolo/mcp@0.2.6` if `KNOLO_MCP_COMMAND`/`KNOLO_MCP_ARGS` omitted), lists the four read-only tools, searches `enterprise refunds`, and checks the `qr_` receipt file on disk has version `openclaw-knolo-query-v1`. It does not start Box or call a model.

The integration page is [docs/integrations/langbot.md](../../docs/integrations/langbot.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
