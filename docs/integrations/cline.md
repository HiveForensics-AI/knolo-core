# Cline

Cline can launch the published Knolo MCP server over local stdio. The example settings are in examples/cline/cline_mcp_settings.json.

Open Cline's MCP Servers panel, import the example, and replace the --config argument with an absolute path to a local Knolo MCP config. That config should point at a pinned Knowledge Image and a writable audit directory. The server does not listen on a port or call a model.

The example is local-first: Cline starts npx -y @knolo/mcp@0.2.7, and the image, pins, policy, and audit directory stay on the host. knolo_search emits an integrity receipt; it is not evidence that the returned claim is true.

Run the offline smoke test from the repository root:

    npm run build --workspace @knolo/core
    npm run build --workspace @knolo/mcp
    node examples/cline/smoke.mjs

