# LobeHub

Live listing:

not submitted

`lhm.plugin.json` at the repository root is the owner declaration for
`@lobehub/market-cli` 0.0.48. The CLI looks for that file in the directory
passed to `--dir`. It requires non-empty `identifier`, `name`, `version`,
and `description` before it authenticates. It has no dry-run. Do not run
`plugin publish` until a maintainer has logged in.

Publish steps, on Node 22 or newer:

1. `npx -y @lobehub/market-cli login`
2. `npx -y @lobehub/market-cli github connect`
3. From the repository root, `npx -y @lobehub/market-cli plugin publish https://github.com/HiveForensics-AI/knolo-core`

The install command is `npx -y @knolo/mcp@0.2.4 --config ${KNOLO_MCP_CONFIG}`.
`KNOLO_MCP_CONFIG` is required. A missing file fails closed. The server does
not listen on a port. There is no remote URL.

The marketplace strips fields it does not know. If the published form does
not ask for `KNOLO_MCP_CONFIG`, set that variable in the install form before
saving the listing. Fill in the live listing above after the page exists.
