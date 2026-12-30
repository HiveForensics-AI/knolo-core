# Nous Hermes Agent

This example connects the Knolo MCP server to
[Nous Research Hermes Agent](https://github.com/NousResearch/hermes-agent)
through Hermes' own MCP client. It is not the Elixir Hermes/Anubis project.

It ships two pinned synthetic Knowledge Images, `v1.v5` and `v2.v5`. They
describe two revisions of a fictional lamp, with different reset instructions
and codes. Use them to show
that Hermes retrieves from the pin it was given, and that an explicit switch to
a newer pin changes the source of the answer. The receipts record which image
answered. They do not decide whether an answer is true.

## Files

- `prepare.mjs` builds `v1.v5`, `v2.v5`, `policy.json`, and `pins.json` from
  `fixtures/v1` and `fixtures/v2`.
- `policy.json` allows read-only `query` and `read` on chunks for
  `mcp:reader`. The default is deny.
- `hermes_smoke.py` is the host-native test. It runs Hermes' MCP discovery and
  registry dispatch, then the official receipt commands.
- `smoke.mjs` is the offline test. It does not need Hermes.

## Hermes configuration

Hermes reads stdio MCP servers from `mcp_servers` in `config.yaml` in its
Hermes home. The example writes this block into a fresh, empty home:

```yaml
mcp_servers:
  knolo:
    command: '/absolute/path/to/node'
    args:
      - '/absolute/path/to/knolo-core/packages/mcp/bin/knolo-mcp.mjs'
      - --config
      - '/absolute/path/to/knolo-mcp.json'
    timeout: 60
```

Use an absolute `command`. A bare `node` makes Hermes use its own managed
Node runtime, which downloads a Node release. The config file must be
absolute. The Knolo config sets `agentId`, `auditDir`, and one mount per
pinned image with `sha256`, `stateRoot`, `policyPath`, `agents`, and
`principal`. A missing or relative path fails closed.

Tool names under Hermes use the form `mcp__knolo__<tool>`:
`mcp__knolo__knolo_status`, `mcp__knolo__knolo_search`,
`mcp__knolo__knolo_get`, and `mcp__knolo__knolo_verify`. Hermes wraps each
result as `{"result": "<tool JSON>"}`.

## Commands

From the repository root (Node 20+):

```bash
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/hermes-agent/prepare.mjs     # only when fixtures change
node --test examples/hermes-agent/smoke.mjs
```

`smoke.mjs` runs three offline checks. It confirms the image sha256 pins, the
policy shape, and that the Knolo server exits non-zero without a config.

### Host-native test

The host-native smoke was tested against official Hermes Agent v1.0.6
(commit `fbf7f03493c196ba2e97a746264e7fa61bf3251e`), with its frozen
Python dependencies including the `mcp` extra. All 19 assertions passed in
each of two independent processes (38 total). No language model was invoked.

If you do not already have the pinned Hermes environment, prepare it in an
external disposable directory using Git, uv and Python 3.14 (the pinned lockfile
requires Python 3.14+). This setup
requires network access to download public dependencies; the smoke itself
does not require a network connection.

```bash
SETUP_DIR="$(mktemp -d)"
git clone https://github.com/NousResearch/hermes-agent.git "$SETUP_DIR/hermes"
git -C "$SETUP_DIR/hermes" checkout --detach fbf7f03493c196ba2e97a746264e7fa61bf3251e
mkdir "$SETUP_DIR/home"
(
  cd "$SETUP_DIR/hermes"
  env HOME="$SETUP_DIR/home" UV_CACHE_DIR="$SETUP_DIR/cache" \
    UV_PROJECT_ENVIRONMENT="$SETUP_DIR/venv" \
    uv --no-config sync --frozen --no-dev --no-install-project --extra mcp --no-build --python 3.14
)
HERMES_SRC="$SETUP_DIR/hermes"
HERMES_PYTHON="$SETUP_DIR/venv/bin/python"
```

Run from the Knolo repository root. Set `HERMES_SRC` to the absolute path of
the official Hermes source checkout and `HERMES_PYTHON` to the absolute path
of its prepared Python environment. Each process uses its own disposable
operating-system home and Hermes home, and inherits no provider credentials.
The script refuses a non-empty Hermes home and the default `~/.hermes`. The path-normalization regression can be run without Hermes or dependencies, including on Python 3.11:

```bash
python3 -m unittest discover -s examples/hermes-agent -p test_hermes_smoke.py
```

```bash
NODE_BIN="$(command -v node)"
RUN_DIR="$(mktemp -d)"
for revision in v1 v2; do
  mkdir -p "$RUN_DIR/$revision-home" "$RUN_DIR/$revision-hermes"
  env -i HOME="$RUN_DIR/$revision-home" \
    HERMES_HOME="$RUN_DIR/$revision-hermes" \
    KNOLO_NODE="$NODE_BIN" \
    PATH="$(dirname "$NODE_BIN"):/usr/bin:/bin" \
    PYTHONPATH="$HERMES_SRC" \
    "$HERMES_PYTHON" examples/hermes-agent/hermes_smoke.py --revision "$revision"
done
```

`PYTHONPATH` points at an official Hermes checkout. The Python environment
must have that checkout's dependencies, including the `mcp` extra. The script
does not install Hermes and does not call a model.
The two disposable Hermes homes retain their exported evidence for inspection.

Each run performs these checks:

1. Hermes discovers the four Knolo tools through `discover_mcp_tools`.
2. `knolo_status` reports the pinned state root.
3. `knolo_search` returns the revision's code and not the other one. It also
   returns a receipt in the run audit directory.
4. `knolo_get` returns the selected object.
5. `knolo_verify` reports the pinned state root.
6. `knolo receipt export` writes a bundle from the search receipt.
7. `knolo receipt verify --pack` accepts the bundle against its own revision.
8. `knolo receipt verify --pack` fails against the other revision.
9. `knolo receipt cite --pack` writes a citation that names the pack sha256 and
   state root.

`knolo_status` does not return the sha256. The sha256 check comes from the
official receipt verify and cite steps.

Expected result (observed using the pinned host):

| Revision | Search and get | Verify against its own image | Verify against other image |
| -------- | -------------- | ---------------------------- | -------------------------- |
| v1       | `KL-AMBER-7`   | Pass                         | Reject                     |
| v2       | `KL-OPAL-42`   | Pass                         | Reject                     |

The exact byte digests and state roots are in [pins.json](pins.json).

### Optional manual chat

After the host-native test, you can ask Hermes a question with a model of your
choice. This step is optional. It needs a model provider and credentials that
you set up yourself. Nothing in the example requires it, and the smoke test
does not run it.

Suggested prompt: "Use the Knolo tools to find the factory reset code for the
Harbor Lamp, and show the object id you used."

## Limits

- The images are synthetic. Their content is about a fictional product.
- Knolo returns receipts for what the MCP server searched. A receipt is an
  integrity check, not proof that a claim is true.
- The example does not add a shared authorization layer or cross-user
  isolation. It shows one local read-only pin per Hermes home.
- The documented smoke invocation uses new disposable homes, no model, and
  no provider credentials.

## Related

- [Hermes Agent integration](../../docs/integrations/hermes-agent.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
