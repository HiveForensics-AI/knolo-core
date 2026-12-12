# Knolo with MCPorter

Run the [MCPorter](https://github.com/openclaw/mcporter) client against the
workspace server with Node 24 or newer. From the repository root, run

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/mcp
npm install --prefix examples/mcporter --no-save --no-package-lock --ignore-scripts mcporter@0.18.0
node examples/mcporter/smoke.mjs
```

The smoke uses a temporary directory and the existing
[fixture builder](../google_adk_python/prepare-fixture.mjs). It checks a refund
search, an empty search, and a replay of the first receipt. It prints the
receipt ID and a verified answer pointer, then removes the fixture. After
installation, it runs without a network connection, model, or API key.

For an existing mount, set `KNOLO_MCP_CONFIG` to the absolute path of your
Knolo config. Replace `support-policy` with your mount ID.

```sh
node examples/mcporter/search.mjs support-policy "enterprise refunds"
```

See the [integration guide](../../docs/integrations/mcporter.md) for the
two configuration files and the output fields.
