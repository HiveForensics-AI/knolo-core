# mcp-preflight

Knolo challenge, **Lane 1** (utility with tests). Refs #294.

`preflight.mjs` starts the Knolo MCP server the way an MCP config entry
describes it, then exits non-zero unless:

- `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status` are listed;
- the image you name is mounted at the `stateRoot` you expect;
- `knolo_verify` reports that image as valid.

It checks integrity only. It does not mean a claim is proven. It is not an
integration for any particular host.

## What it trusts

- It believes the server's own answers. A modified or fake server can report any
  `stateRoot` and still get `PASS`, so pin the server version you launch.
- It runs the `command` in the config with your environment. Use it only on a
  config you trust.
- Your MCP host may pass a different environment, so `PASS` does not guarantee
  that the host will work.
- Server output can contain secrets, so failures leave it out. Add
  `--show-server-output` to print it, and take care in shared CI logs.

## Input format

A JSON file with `mcpServers.<name>.command` and `.args`, as in
[`mcp-config.json`](mcp-config.json). Hosts differ in file location and schema;
check your host's own documentation. Optional `env` and `cwd` fields are applied
as written; host placeholders such as `${VAR}` are not expanded.

## Run

Replace the path in `mcp-config.json`, then from the repository root:

```sh
node examples/mcp-preflight/preflight.mjs examples/mcp-preflight/mcp-config.json \
  --image <mount id> --state-root <sha256-... from your pin>
```

| Option                  | Meaning                                                        |
| ----------------------- | -------------------------------------------------------------- |
| `--server <name>`       | Entry under `mcpServers` (default `knolo`)                     |
| `--local-mcp <file>`    | Run a local `knolo-mcp.mjs` instead of `npx -y @knolo/mcp@...` |
| `--knolo-config <file>` | Replace the value after `--config`                             |
| `--timeout-ms <n>`      | Per-request timeout (default 30000)                            |
| `--show-server-output`  | Include server output in failure messages                      |

It exits 0 and prints `PASS` when every check holds, otherwise 1 and `FAIL`.

Tested on Linux only. The command is spawned without a shell, so on Windows an
`npx` entry may not start; use `--local-mcp`.

## Verify offline

```sh
npm install
npm run build --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/box --workspace @knolo/mcp --workspace @knolo/cli
node --test examples/mcp-preflight/smoke.test.mjs
```

`npm install` needs the network; the test does not. It builds a temporary image,
reads `command` and `args` from the shipped `mcp-config.json`, swaps `npx` for
the local server bin, and checks the passing case, an entry that sets `env` and
`cwd`, and the failing ones: wrong `stateRoot`, unknown image id, a bad timeout,
and changed image bytes. Stand-in servers cover hidden output, a stray `null`
line, and a server that ignores the stop signal. The Knolo server refuses
to start on a tampered image.
