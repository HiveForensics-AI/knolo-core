import marimo

__generated_with = "0.26.1"
app = marimo.App(width="medium")


@app.cell
def _():
    import json
    from pathlib import Path
    import sys

    import marimo as mo
    from marimo._server.ai.mcp.client import MCPClient, MCPServerStatus

    example_dir = str(Path(__file__).resolve().parent)
    if example_dir not in sys.path:
        sys.path.insert(0, example_dir)
    import server as knolo_server

    return MCPClient, MCPServerStatus, Path, json, knolo_server, mo


@app.cell
def _(knolo_server, mo):
    config_path = knolo_server.mcp_config_path()
    query_input = mo.ui.text(
        value="enterprise refunds",
        label="Search query",
    )
    limit_input = mo.ui.number(
        value=4,
        start=1,
        stop=20,
        step=1,
        label="Hit limit",
    )
    header = mo.md(
        f"""
        # Knolo MCP explorer in marimo

        This reactive notebook connects marimo's `MCPClient` to `@knolo/mcp` over stdio.
        It does not call a model and does not read an API key.

        Active config: `{config_path or "unset (set KNOLO_MCP_CONFIG)"}`
        """
    )
    mo.vstack([header, query_input, limit_input])
    return config_path, limit_input, query_input


@app.cell
async def _(
    MCPClient,
    MCPServerStatus,
    Path,
    config_path,
    json,
    knolo_server,
    limit_input,
    query_input,
):
    query_report = None
    if config_path is not None and query_input.value.strip():
        client = MCPClient()
        await client.configure(knolo_server.marimo_mcp_config(config_path))
        try:
            if client.get_server_status(knolo_server.SERVER_NAME) != MCPServerStatus.CONNECTED:
                raise RuntimeError("Failed to connect to the Knolo MCP server.")

            def _decode(result):
                if client.is_error_result(result):
                    raise RuntimeError(client.format_tool_error(result))
                converted = client.convert_tool_result(result)
                return json.loads(converted) if isinstance(converted, str) else converted

            verify_name = knolo_server.namespaced_tool_name("knolo_verify")
            verify_body = _decode(
                await client.invoke_tool(
                    verify_name,
                    client.create_tool_params(verify_name, {}),
                )
            )
            search_name = knolo_server.namespaced_tool_name("knolo_search")
            search_body = _decode(
                await client.invoke_tool(
                    search_name,
                    client.create_tool_params(
                        search_name,
                        {
                            "query": query_input.value.strip(),
                            "limit": int(limit_input.value),
                        },
                    ),
                )
            )
            receipt_record = None
            receipts = search_body.get("receipts") or []
            if receipts and isinstance(receipts[0], dict):
                receipt_id = receipts[0].get("receiptId")
                raw_cfg = json.loads(config_path.read_text(encoding="utf-8"))
                receipt_file = Path(raw_cfg["auditDir"]) / f"{receipt_id}.json"
                if receipt_file.is_file():
                    receipt_record = json.loads(
                        receipt_file.read_text(encoding="utf-8")
                    )
            query_report = {
                "tools": sorted(
                    tool.name
                    for tool in client.get_tools_by_server(knolo_server.SERVER_NAME)
                ),
                "verify": verify_body,
                "search": search_body,
                "receipt": receipt_record,
            }
        finally:
            await client.disconnect_from_all_servers()
    return (query_report,)


@app.cell
def _(mo, query_report):
    if query_report is None:
        summary = mo.md(
            "Set `KNOLO_MCP_CONFIG` to an absolute `knolo-mcp.json` path and enter a query."
        )
    else:
        hits = query_report["search"].get("hits", [])
        receipt = query_report.get("receipt") or {}
        verify_results = query_report["verify"].get("results", [])
        verified_ok = bool(verify_results) and all(
            item.get("valid") is True for item in verify_results
        )
        hit_lines = "\n".join(
            f"- `{hit.get('imageId')}` / `{hit.get('objectId')}` "
            f"(`{hit.get('stateRoot')}`): {hit.get('excerpt')}"
            for hit in hits
        ) or "- No matching hits."
        summary = mo.md(
            f"""
            ## Verified mount and query output

            - Tools exposed: `{", ".join(query_report["tools"])}`
            - Mount pin verification valid: `{verified_ok}`
            - Receipt ID: `{receipt.get("receiptId", "none")}` (version `{receipt.get("version", "none")}`, hitCount `{receipt.get("hitCount", 0)}`)

            ### Hits

            {hit_lines}

            A receipt is an integrity check. It does not mean a claim is proven.
            Verification checks the image bytes, the state root, and the policy root.
            """
        )
    summary
    return (summary,)


if __name__ == "__main__":
    app.run()
