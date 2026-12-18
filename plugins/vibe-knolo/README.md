# Knolo for Mistral Vibe

Use `/knolo:cite` to answer with a passage from a pinned Knowledge Image.
A valid receipt can replay an empty search. The skill checks that the
selected object was actually returned before it attaches a citation.

## Install in a trusted project

1. Copy this folder to `.vibe/plugins/knolo/` in the project.
2. In the **copy** of [mcp.json](mcp.json), replace the final argument with
   the absolute path to your [Knolo config](../../packages/mcp/README.md).
   Keep the config, policy, image and audit directory outside the plugin.
   The sample starts `@knolo/mcp@0.2.4` over stdio using `npx` and Node 20+.
   The initial download may need network access.
3. Run `/reload-plugins` in Vibe, then check `/plugins` and `/mcp`. Select
   the plugin's tools if you also have a standalone Knolo server. In Vibe
   3.2.3 the default group for this plugin is `plugin_knolo_knolo`.

Try `/knolo:cite Which refund window applies to the monthly plan?` with the
[demo policy](../../examples/google_adk_python/prepare-fixture.mjs).
The [integration guide](../../docs/integrations/mistral-vibe.md) explains
how to create the demo config and request a portable citation.

## Check offline

From the repository root, after installing workspace dependencies, run

```sh
npm run build --workspace @knolo/core
node packages/cli/bin/knolo.mjs skill check plugins/vibe-knolo/skills/cite --query receipt --json
node --test packages/mcp/test/vibe.test.mjs
```

The `sr_` id checks the skill's own note. A mounted search returns a
separate `qr_` id. Tests use the existing multi-hit and empty-result bundles.

To also exercise Vibe's plugin resolver and stdio client, use a Python 3.12
virtual environment. The optional test uses the host APIs in the version
below. Only the dependency install needs the network.

```sh
python -m pip install mistral-vibe==3.2.3
npm run build --workspace @knolo/mcp
python -B plugins/vibe-knolo/test/smoke.py
```

The smoke starts a temporary Vibe home, uses the workspace server in place
of `npx`, and checks the monthly-plan hit against a fresh redacted bundle.
It runs without a model or an API key.

## License

Apache-2.0
