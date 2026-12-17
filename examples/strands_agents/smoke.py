"""Register Knolo MCP tools on a Strands Agent and run search, get, and verify offline.

No model call and no API key. The managed MCP client closes when the Agent exits.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
from typing import Any

from strands import Agent
from strands.models.model import Model

import server

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]
NARROW_TOOLS = [
    "knolo_get",
    "knolo_search",
]
GRAPH_TOOLS = [
    "knolo_cortex_verify",
    "knolo_kar_evaluate",
    "knolo_kar_verify",
]


class NeverCalledModel(Model):
    """Stub Strands model that fails immediately if any inference call occurs."""

    def update_config(self, **model_config: Any) -> None:
        pass

    def get_config(self) -> dict[str, Any]:
        return {}

    async def structured_output(
        self,
        output_model: Any,
        prompt: Any,
        system_prompt: str | None = None,
        **kwargs: Any,
    ) -> Any:
        raise AssertionError("Model inference must not be called in offline smoke.")

    async def stream(
        self,
        messages: Any,
        tool_specs: Any = None,
        system_prompt: str | None = None,
        **kwargs: Any,
    ) -> Any:
        raise AssertionError("Model inference must not be called in offline smoke.")
        yield  # pragma: no cover


def blocked_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = work_dir / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked = work_dir / "knolo-mcp-blocked.json"
    blocked.write_text(json.dumps(config), encoding="utf-8")
    return blocked


def result_text(result: object) -> str:
    if isinstance(result, str):
        return result
    if isinstance(result, dict):
        content = result.get("content")
        if isinstance(content, list):
            parts = [
                item["text"]
                for item in content
                if isinstance(item, dict) and isinstance(item.get("text"), str)
            ]
            if parts:
                return "\n".join(parts)
    return json.dumps(result, default=str)


def json_body(result: object, label: str) -> dict[str, Any]:
    if isinstance(result, dict):
        structured = result.get("structuredContent")
        if isinstance(structured, dict):
            return structured
    text = result_text(result).strip()
    if text.startswith("{"):
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    raise SystemExit(f"{label} did not return a JSON object: {text}")


def assert_server_helpers() -> None:
    if server.mcp_config_path({}) is not None:
        raise SystemExit("empty KNOLO_MCP_CONFIG should return None")
    try:
        server.mcp_config_path({"KNOLO_MCP_CONFIG": "relative/knolo-mcp.json"})
    except ValueError:
        pass
    else:
        raise SystemExit("relative KNOLO_MCP_CONFIG must fail")

    try:
        server.server_args({"KNOLO_MCP_ARGS": '{"bad": true}'})
    except ValueError:
        pass
    else:
        raise SystemExit("non-array KNOLO_MCP_ARGS must fail")

    spaced = Path("/tmp/knolo dir with spaces/knolo-mcp.json")
    default_params = server.server_parameters(spaced, env={})
    if default_params.command != "npx":
        raise SystemExit(f"default command {default_params.command!r}")
    if default_params.args != ["-y", server.PUBLISHED_PACKAGE, "--config", str(spaced)]:
        raise SystemExit(f"default args {default_params.args!r}")


def assert_agent_tools(config_path: Path) -> tuple[list[str], str, str]:
    with Agent(
        model=NeverCalledModel(),
        tools=[server.mcp_client(config_path)],
        callback_handler=None,
    ) as agent:
        names = sorted(agent.tool_names)
        if names != EXPECTED_TOOLS:
            raise SystemExit(f"tools {names}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise SystemExit(f"unexpected graph tool {graph_tool}")

        search_result = agent.tool.knolo_search(query="enterprise refunds", limit=4)
        if search_result.get("status") != "success":
            raise SystemExit(f"search failed: {search_result!r}")
        body = json_body(search_result, "knolo_search")
        hits = body.get("hits")
        receipts = body.get("receipts")
        if not isinstance(hits, list) or len(hits) != 1:
            raise SystemExit(f"hits {hits!r}")
        hit = hits[0]
        excerpt = str(hit.get("excerpt", ""))
        if "Annual enterprise refunds" not in excerpt:
            raise SystemExit(f"excerpt {excerpt!r}")
        object_id = hit.get("objectId")
        state_root = hit.get("stateRoot")
        image_id = hit.get("imageId")
        if not isinstance(object_id, str) or not object_id:
            raise SystemExit(f"objectId {object_id!r}")
        if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
            raise SystemExit(f"stateRoot {state_root!r}")
        if not isinstance(image_id, str) or not image_id:
            raise SystemExit(f"imageId {image_id!r}")
        if not isinstance(receipts, list) or not receipts:
            raise SystemExit("missing receipt")
        receipt_id = receipts[0].get("receiptId")
        if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
            raise SystemExit(f"receiptId {receipt_id!r}")

        get_result = agent.tool.knolo_get(
            imageId=image_id,
            objectId=object_id,
            stateRoot=state_root,
        )
        if get_result.get("status") != "success":
            raise SystemExit(f"get failed: {get_result!r}")
        get_body = json_body(get_result, "knolo_get")
        if get_body.get("objectId") != object_id:
            raise SystemExit(f"get objectId mismatch: {get_body!r}")
        if get_body.get("stateRoot") != state_root:
            raise SystemExit(f"get stateRoot mismatch: {get_body!r}")
        if "Annual enterprise refunds" not in str(get_body.get("content", "")):
            raise SystemExit(f"get content mismatch: {get_body!r}")

        verify_result = agent.tool.knolo_verify(imageId=image_id)
        if verify_result.get("status") != "success":
            raise SystemExit(f"verify failed: {verify_result!r}")
        verify_body = json_body(verify_result, "knolo_verify")
        results = verify_body.get("results")
        if not isinstance(results, list) or len(results) != 1:
            raise SystemExit(f"verify results mismatch: {verify_body!r}")
        if results[0].get("valid") is not True:
            raise SystemExit(f"verify failed body: {verify_body!r}")
        if results[0].get("stateRoot") != state_root:
            raise SystemExit(f"verify stateRoot mismatch: {verify_body!r}")

        return names, excerpt, receipt_id


def assert_narrow_prefixed_registration(config_path: Path) -> list[str]:
    client = server.mcp_client(
        config_path,
        allowed_tools=NARROW_TOOLS,
        prefix="policy",
    )
    with Agent(
        model=NeverCalledModel(),
        tools=[client],
        callback_handler=None,
    ) as agent:
        expected = [f"policy_{name}" for name in NARROW_TOOLS]
        names = sorted(agent.tool_names)
        if names != expected:
            raise SystemExit(f"narrow tools {names}")
        return names


def assert_audit_unavailable(config_path: Path) -> None:
    with Agent(
        model=NeverCalledModel(),
        tools=[server.mcp_client(config_path)],
        callback_handler=None,
    ) as agent:
        result = agent.tool.knolo_search(query="refunds", limit=1)
        text = result_text(result)
        if result.get("status") != "error" or "AUDIT_UNAVAILABLE" not in text:
            raise SystemExit(f"audit error {result!r}")


def main() -> None:
    assert_server_helpers()
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    names, excerpt, receipt_id = assert_agent_tools(config_path)
    narrow = assert_narrow_prefixed_registration(config_path)
    with tempfile.TemporaryDirectory(prefix="knolo-audit-") as tmp:
        assert_audit_unavailable(blocked_config(config_path, Path(tmp)))
    json.dump(
        {
            "tools": names,
            "narrow": narrow,
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "verified": True,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
