"""Discover Knolo MCP tools through marimo's MCPClient and verify end-to-end.

No model call and no API key. The client disconnects before the process exits.
"""

from __future__ import annotations

import asyncio
import importlib.util
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from marimo._config.config_schema import MCPServerStdioConfig
from marimo._server.ai.mcp.client import MCPClient, MCPServerStatus
from marimo._server.ai.mcp.config import MCPServerDefinitionFactory
from marimo._server.ai.mcp.transport import MCPTransportType

import server

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]

GRAPH_TOOLS = [
    "knolo_cortex_verify",
    "knolo_kar_evaluate",
    "knolo_kar_verify",
]

KITE_TOOLS = [
    "knolo_kite_evaluate",
    "knolo_kite_verify",
]


def assert_template_marimo_toml() -> None:
    template_path = Path(__file__).resolve().parent / "marimo.toml"
    mcp_cfg = server.load_marimo_toml_mcp_config(template_path)
    knolo_cfg = mcp_cfg.mcpServers.get(server.SERVER_NAME)
    if not isinstance(knolo_cfg, MCPServerStdioConfig):
        raise SystemExit(
            f"template marimo.toml did not parse as stdio config: {knolo_cfg!r}"
        )
    definition = MCPServerDefinitionFactory.from_config(
        server.SERVER_NAME, knolo_cfg
    )
    if definition.transport != MCPTransportType.STDIO:
        raise SystemExit(f"unexpected transport {definition.transport!r}")
    if knolo_cfg.command != "npx":
        raise SystemExit(f"template command {knolo_cfg.command!r}")
    args = list(knolo_cfg.args) if isinstance(knolo_cfg.args, list) else []
    if args[:2] != ["-y", server.PUBLISHED_PACKAGE] or "--config" not in args:
        raise SystemExit(f"template args {args!r}")


def blocked_config(config_path: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = config_path.parent / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = config_path.parent / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def parse_tool_body(client: MCPClient, result: object) -> dict:
    if client.is_error_result(result):
        raise SystemExit(f"tool returned error: {client.format_tool_error(result)}")
    converted = client.convert_tool_result(result)
    if isinstance(converted, dict):
        return converted
    if isinstance(converted, str):
        parsed = json.loads(converted)
        if isinstance(parsed, dict):
            return parsed
    raise SystemExit(f"tool returned non-object body: {converted!r}")


async def invoke_json(
    client: MCPClient,
    tool_name: str,
    arguments: dict | None = None,
) -> dict:
    namespaced = server.namespaced_tool_name(tool_name)
    params = client.create_tool_params(namespaced, arguments or {})
    result = await client.invoke_tool(namespaced, params)
    return parse_tool_body(client, result)


async def configure_from_rendered_toml(config_path: Path) -> MCPClient:
    with tempfile.TemporaryDirectory(prefix="knolo-marimo-toml-") as tmp_dir:
        toml_path = Path(tmp_dir) / "marimo.toml"
        toml_path.write_text(
            server.render_marimo_toml(config_path),
            encoding="utf-8",
        )
        mcp_cfg = server.load_marimo_toml_mcp_config(toml_path)
    knolo_cfg = mcp_cfg.mcpServers.get(server.SERVER_NAME)
    if not isinstance(knolo_cfg, MCPServerStdioConfig):
        raise SystemExit(f"rendered marimo.toml config invalid: {knolo_cfg!r}")
    definition = MCPServerDefinitionFactory.from_config(
        server.SERVER_NAME, knolo_cfg
    )
    if definition.transport != MCPTransportType.STDIO:
        raise SystemExit(f"unexpected transport {definition.transport!r}")

    client = MCPClient()
    await client.configure(mcp_cfg)
    status = client.get_server_status(server.SERVER_NAME)
    if status != MCPServerStatus.CONNECTED:
        conn = client.connections.get(server.SERVER_NAME)
        detail = conn.error_message if conn else "no connection record"
        await client.disconnect_from_all_servers()
        raise SystemExit(f"marimo MCPClient failed to connect: {status} ({detail})")
    return client


async def assert_audit_unavailable(config_path: Path) -> None:
    blocked_path = blocked_config(config_path)
    client = await configure_from_rendered_toml(blocked_path)
    try:
        namespaced = server.namespaced_tool_name("knolo_search")
        params = client.create_tool_params(
            namespaced, {"query": "refunds", "limit": 1}
        )
        result = await client.invoke_tool(namespaced, params)
        if not client.is_error_result(result):
            raise SystemExit(
                "audit error did not fail closed: "
                f"{json.dumps(client.convert_tool_result(result), default=str)}"
            )
        text = client.format_tool_error(result)
        if "AUDIT_UNAVAILABLE" not in text:
            raise SystemExit(f"audit error missing AUDIT_UNAVAILABLE: {text}")
        if "Annual enterprise refunds" in text:
            raise SystemExit(f"audit error leaked chunk text: {text}")
    finally:
        await client.disconnect_from_all_servers()


def assert_startup_failure_clean(config_path: Path) -> None:
    command = server.server_command()
    args = server.server_args()
    missing = config_path.parent / "missing-knolo-mcp.json"
    invalid = config_path.parent / "knolo-mcp-invalid.json"
    invalid.write_text("{not json", encoding="utf-8")
    for target, expected_code in (
        (missing, "IMAGE_UNAVAILABLE"),
        (invalid, "IMAGE_INVALID"),
    ):
        completed = subprocess.run(
            [command, *args, "--config", str(target)],
            check=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if completed.returncode == 0:
            raise SystemExit(f"{expected_code} config exited 0")
        if completed.stdout != "":
            raise SystemExit(
                f"{expected_code} startup wrote to stdout: {completed.stdout!r}"
            )
        if expected_code not in completed.stderr:
            raise SystemExit(completed.stderr or f"missing {expected_code}")
        if "serving stdio" in completed.stderr:
            raise SystemExit(
                f"server served tools after {expected_code} config"
            )


def assert_notebook_executes() -> str:
    notebook_path = Path(__file__).resolve().parent / "notebook.py"
    spec = importlib.util.spec_from_file_location(
        "knolo_marimo_notebook_smoke", notebook_path
    )
    if spec is None or spec.loader is None:
        raise SystemExit(f"unable to load notebook at {notebook_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    _, defs = module.app.run()
    report = defs.get("query_report")
    if not isinstance(report, dict):
        raise SystemExit(f"notebook produced no query_report: {report!r}")
    if report.get("tools") != EXPECTED_TOOLS:
        raise SystemExit(f"notebook tools {report.get('tools')!r}")
    verify_results = (report.get("verify") or {}).get("results")
    if not isinstance(verify_results, list) or not verify_results:
        raise SystemExit(f"notebook verify {report.get('verify')!r}")
    if verify_results[0].get("valid") is not True:
        raise SystemExit(f"notebook verify invalid {verify_results[0]!r}")
    hits = (report.get("search") or {}).get("hits")
    if not isinstance(hits, list) or len(hits) != 1:
        raise SystemExit(f"notebook hits {hits!r}")
    receipt = report.get("receipt")
    if not isinstance(receipt, dict):
        raise SystemExit(f"notebook missing disk receipt: {receipt!r}")
    if receipt.get("version") != "openclaw-knolo-query-v1":
        raise SystemExit(f"notebook receipt version {receipt.get('version')!r}")
    receipt_id = receipt.get("receiptId")
    if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
        raise SystemExit(f"notebook receiptId {receipt_id!r}")
    return receipt_id


async def run_mcp_smoke(config_path: Path) -> dict[str, object]:
    client = await configure_from_rendered_toml(config_path)
    try:
        raw_tools = sorted(
            tool.name for tool in client.get_tools_by_server(server.SERVER_NAME)
        )
        if raw_tools != EXPECTED_TOOLS:
            raise SystemExit(f"tools {raw_tools}")

        namespaced_tools = sorted(client.tool_registry.keys())
        expected_namespaced = sorted(
            server.namespaced_tool_name(tool) for tool in EXPECTED_TOOLS
        )
        if namespaced_tools != expected_namespaced:
            raise SystemExit(f"namespaced tools {namespaced_tools}")

        for excluded in (*GRAPH_TOOLS, *KITE_TOOLS):
            if excluded in raw_tools:
                raise SystemExit(f"unexpected tool {excluded}")

        status_body = await invoke_json(client, "knolo_status")
        mounts = status_body.get("mounts")
        if not isinstance(mounts, list) or not mounts:
            raise SystemExit(f"status {status_body!r}")
        if mounts[0].get("status") != "ready":
            raise SystemExit(f"mount status {mounts[0]!r}")

        verify_body = await invoke_json(client, "knolo_verify")
        verify_results = verify_body.get("results")
        if not isinstance(verify_results, list) or not verify_results:
            raise SystemExit(f"verify {verify_body!r}")
        if verify_results[0].get("valid") is not True:
            raise SystemExit(f"verify {verify_results[0]!r}")

        search_body = await invoke_json(
            client,
            "knolo_search",
            {"query": "enterprise refunds", "limit": 4},
        )
        hits = search_body.get("hits")
        receipts = search_body.get("receipts")
        if not isinstance(hits, list) or len(hits) != 1:
            raise SystemExit(f"hits {hits!r}")
        hit = hits[0]
        if not isinstance(hit, dict):
            raise SystemExit(f"hit {hit!r}")
        excerpt = str(hit.get("excerpt", ""))
        if "Annual enterprise refunds" not in excerpt:
            raise SystemExit(f"excerpt {excerpt!r}")
        image_id = hit.get("imageId")
        object_id = hit.get("objectId")
        state_root = hit.get("stateRoot")
        if not isinstance(image_id, str) or not image_id:
            raise SystemExit(f"imageId {image_id!r}")
        if not isinstance(object_id, str) or not object_id:
            raise SystemExit(f"objectId {object_id!r}")
        if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
            raise SystemExit(f"stateRoot {state_root!r}")
        if verify_results[0].get("stateRoot") != state_root:
            raise SystemExit(
                f"verify stateRoot {verify_results[0].get('stateRoot')!r} != {state_root!r}"
            )
        if not isinstance(receipts, list) or not receipts:
            raise SystemExit("missing receipt")
        receipt_row = receipts[0]
        if not isinstance(receipt_row, dict):
            raise SystemExit(f"receipt {receipt_row!r}")
        receipt_id = receipt_row.get("receiptId")
        if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
            raise SystemExit(f"receiptId {receipt_id!r}")
        if receipt_row.get("stateRoot") != state_root:
            raise SystemExit(f"receipt stateRoot {receipt_row.get('stateRoot')!r}")

        config = json.loads(config_path.read_text(encoding="utf-8"))
        receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if receipt.get("version") != "openclaw-knolo-query-v1":
            raise SystemExit(f"receipt version {receipt.get('version')!r}")
        if receipt.get("hitCount") != 1:
            raise SystemExit(f"receipt hitCount {receipt.get('hitCount')!r}")

        get_body = await invoke_json(
            client,
            "knolo_get",
            {
                "imageId": image_id,
                "objectId": object_id,
                "stateRoot": state_root,
            },
        )
        chunk_text = str(get_body.get("text") or get_body.get("content") or "")
        if "Annual enterprise refunds are available within 30 days." not in chunk_text:
            raise SystemExit(f"knolo_get body {get_body!r}")
        if get_body.get("stateRoot") != state_root:
            raise SystemExit(f"knolo_get stateRoot {get_body.get('stateRoot')!r}")
    finally:
        await client.disconnect_from_all_servers()

    await assert_audit_unavailable(config_path)
    return {
        "tools": raw_tools,
        "namespacedTools": namespaced_tools,
        "excerpt": excerpt,
        "objectId": object_id,
        "stateRoot": state_root,
        "receiptId": receipt_id,
        "verified": True,
        "getVerified": True,
        "modelCalled": False,
    }


def main() -> None:
    assert_template_marimo_toml()
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    summary = asyncio.run(run_mcp_smoke(config_path))
    assert_startup_failure_clean(config_path)
    summary["notebookReceiptId"] = assert_notebook_executes()
    summary["notebookVerified"] = True
    json.dump(summary, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
