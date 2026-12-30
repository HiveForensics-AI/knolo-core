# Nous Hermes Agent

Nous Research [Hermes Agent](https://github.com/NousResearch/hermes-agent) can
run the Knolo MCP server over stdio. The example is
[`examples/hermes-agent`](../../examples/hermes-agent/README.md). It is not
the Elixir Hermes/Anubis project.

Hermes reads stdio servers from `mcp_servers` in the `config.yaml` of its
Hermes home. The Knolo entry runs the local `knolo-mcp` binary with an
absolute path to a Knolo config:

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

The Knolo config pins each image by `sha256` and `stateRoot`, and sets a
policy. The server does not listen on a port. It does not download images,
write knowledge, or call a model. A missing or relative config fails closed.
A bare `node` command makes Hermes use its own managed Node runtime, so the
example uses an absolute path.

Hermes registers the tools as `mcp__knolo__knolo_status`,
`mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`, and
`mcp__knolo__knolo_verify`. A `knolo_search` call writes an
`openclaw-knolo-query-v1` receipt to the audit directory before it returns
hits. Each hit carries an object id and the image state root.

The example ships two synthetic images pinned separately. Switching Hermes to
the newer pin is an explicit config change. Receipts from the old pin still
verify against the old image, and they fail against the new one. The example
does not add cross-user authorization or production deployment.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

## Offline check

From a `knolo-core` checkout, after building `@knolo/core` and `@knolo/mcp`:

```bash
node --test examples/hermes-agent/smoke.mjs
```

This check verifies the image pins and the fail-closed config. It does not run
Hermes.

## Host-native check

The host-native test runs Hermes' MCP client against the Knolo server and then
runs the official `knolo receipt export`, `verify --pack`, and `cite --pack`
commands. It needs an official Hermes checkout and its Python dependencies. It
runs in fresh, disposable OS and Hermes homes without provider credentials. The
full commands are in the
[example README](../../examples/hermes-agent/README.md#host-native-test).

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Kiro integration](kiro.md)
- Hermes MCP documentation: https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp
