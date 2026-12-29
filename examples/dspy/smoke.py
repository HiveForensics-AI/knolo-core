"""Offline DSPy MCP smoke test for @knolo/mcp.

Wraps Knolo MCP tools with dspy.Tool.from_mcp_tool over an mcp stdio session,
calls knolo_search and knolo_verify directly through DSPy's tool interface,
checks narrow tool registration, and confirms fail-closed behavior for missing
configs, relative configs, unwritable auditDir, and tampered image digests.

No live model is configured or called.
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from mcp import ClientSession
from mcp.client.stdio import stdio_client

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


def _flip_hex_char(value: str) -> str:
    if not value:
        raise ValueError("hex string must not be empty")
    return ("1" if value[0] == "0" else "0") + value[1:]


def _parse_tool_json(result: Any) -> dict[str, Any]:
    if isinstance(result, dict):
        return result
    if isinstance(result, str):
        parsed = json.loads(result)
        if isinstance(parsed, dict):
            return parsed
    raise SystemExit(f"Expected JSON object from DSPy tool, got: {result!r}")


def _write_blocked_audit_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    blocker = work_dir / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    config["auditDir"] = str(blocker / "audit")
    blocked_path = work_dir / "knolo-mcp-blocked.json"
    blocked_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    return blocked_path


def _write_tampered_sha_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    config["mounts"][0]["sha256"] = _flip_hex_char(config["mounts"][0]["sha256"])
    tampered_path = work_dir / "knolo-mcp-tampered-sha256.json"
    tampered_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    return tampered_path


def _write_tampered_state_root_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    root = config["mounts"][0]["stateRoot"]
    prefix = "sha256-"
    if not isinstance(root, str) or not root.startswith(prefix):
        raise SystemExit(f"Unexpected stateRoot format: {root!r}")
    config["mounts"][0]["stateRoot"] = prefix + _flip_hex_char(root[len(prefix):])
    tampered_path = work_dir / "knolo-mcp-tampered-stateroot.json"
    tampered_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    return tampered_path


def _write_tampered_image_bytes_config(config_path: Path, work_dir: Path) -> Path:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    src_image = Path(config["mounts"][0]["path"])
    raw = bytearray(src_image.read_bytes())
    raw[-1] ^= 0x01
    tampered_image = work_dir / "tampered.v5"
    tampered_image.write_bytes(bytes(raw))
    config["mounts"][0]["path"] = str(tampered_image)
    tampered_path = work_dir / "knolo-mcp-tampered-bytes.json"
    tampered_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    return tampered_path


def _assert_cli_fails_closed(config_arg: str, expected_text: str | None = None) -> None:
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    args = [command, *server.server_args(), "--config", config_arg]
    completed = subprocess.run(
        args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
    )
    if completed.returncode == 0:
        raise SystemExit(
            f"Expected non-zero exit for {config_arg}, got 0. stdout={completed.stdout!r}"
        )
    combined = (completed.stdout or "") + "\n" + (completed.stderr or "")
    if expected_text and expected_text not in combined:
        raise SystemExit(
            f"Expected {expected_text!r} in failure output for {config_arg}, got: {combined!r}"
        )


def _assert_relative_config_rejected() -> None:
    prev = os.environ.get("KNOLO_MCP_CONFIG")
    try:
        os.environ["KNOLO_MCP_CONFIG"] = "relative/knolo-mcp.json"
        try:
            server.mcp_config_path()
        except ValueError:
            return
        raise SystemExit("mcp_config_path() must reject relative paths.")
    finally:
        if prev is None:
            os.environ.pop("KNOLO_MCP_CONFIG", None)
        else:
            os.environ["KNOLO_MCP_CONFIG"] = prev


@contextmanager
def _ensure_smoke_environment():
    """Use caller env when set, or mount examples/glama locally for zero-setup offline runs."""
    here = Path(__file__).resolve().parent
    repo_root = here.parent.parent
    saved_env = {
        key: os.environ.get(key)
        for key in ("KNOLO_MCP_CONFIG", "KNOLO_MCP_COMMAND", "KNOLO_MCP_ARGS")
    }
    tmp_dir = Path(tempfile.mkdtemp(prefix="knolo-dspy-smoke-"))
    try:
        existing_config = server.mcp_config_path()
        if existing_config is not None:
            yield existing_config, tmp_dir
            return

        mcp_bin = repo_root / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"
        demo_dir = repo_root / "examples" / "glama"
        pins = json.loads((demo_dir / "pins.json").read_text(encoding="utf-8"))
        audit_dir = tmp_dir / "audit"
        audit_dir.mkdir(parents=True, exist_ok=True)
        config_path = tmp_dir / "knolo-mcp.json"
        config = {
            "agentId": "dspy",
            "auditDir": str(audit_dir),
            "mounts": [
                {
                    "id": "glama-demo",
                    "path": str(demo_dir / "demo.v5"),
                    "sha256": pins["sha256"],
                    "stateRoot": pins["stateRoot"],
                    "policyPath": str(demo_dir / "policy.json"),
                    "agents": ["dspy"],
                    "principal": "mcp:reader",
                }
            ],
        }
        config_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
        os.environ["KNOLO_MCP_CONFIG"] = str(config_path)
        os.environ.setdefault("KNOLO_MCP_COMMAND", "node")
        os.environ.setdefault("KNOLO_MCP_ARGS", json.dumps([str(mcp_bin)]))
        yield config_path, tmp_dir
    finally:
        for key, value in saved_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        shutil.rmtree(tmp_dir, ignore_errors=True)


async def _assert_search_and_verify(config_path: Path) -> tuple[list[str], str, str]:
    params = server.server_parameters(config_path)
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            dspy_tools = server.wrap_mcp_tools(session, listed.tools)
            names = sorted(tool.name for tool in dspy_tools)
            if names != EXPECTED_TOOLS:
                raise SystemExit(f"Expected tools {EXPECTED_TOOLS}, got {names}")
            for graph_tool in GRAPH_TOOLS:
                if graph_tool in names:
                    raise SystemExit(f"Unexpected graph tool {graph_tool}")

            by_name = {tool.name: tool for tool in dspy_tools}
            search_raw = await by_name["knolo_search"].acall(
                query="enterprise refunds",
                limit=4,
            )
            search_body = _parse_tool_json(search_raw)
            hits = search_body.get("hits")
            receipts = search_body.get("receipts")
            if not isinstance(hits, list) or len(hits) < 1:
                raise SystemExit(f"Expected hits, got {hits!r}")
            hit = hits[0]
            excerpt = str(hit.get("excerpt", ""))
            if "Annual enterprise refunds" not in excerpt:
                raise SystemExit(f"Unexpected excerpt: {excerpt!r}")
            object_id = hit.get("objectId")
            state_root = hit.get("stateRoot")
            if not isinstance(object_id, str) or not object_id:
                raise SystemExit(f"Missing objectId: {object_id!r}")
            if not isinstance(state_root, str) or not state_root.startswith("sha256-"):
                raise SystemExit(f"Invalid stateRoot: {state_root!r}")
            if not isinstance(receipts, list) or not receipts:
                raise SystemExit("Missing receipts array in knolo_search response.")
            receipt_row = receipts[0]
            receipt_id = receipt_row.get("receiptId")
            if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
                raise SystemExit(f"Invalid receiptId: {receipt_id!r}")
            if receipt_row.get("stateRoot") != state_root:
                raise SystemExit(f"Receipt stateRoot mismatch: {receipt_row!r}")

            cfg = json.loads(config_path.read_text(encoding="utf-8"))
            receipt_file = Path(cfg["auditDir"]) / f"{receipt_id}.json"
            if not receipt_file.is_file():
                raise SystemExit(f"Receipt file missing on disk: {receipt_file}")
            receipt_doc = json.loads(receipt_file.read_text(encoding="utf-8"))
            if receipt_doc.get("version") != "openclaw-knolo-query-v1":
                raise SystemExit(f"Unexpected receipt version: {receipt_doc!r}")

            verify_raw = await by_name["knolo_verify"].acall()
            verify_body = _parse_tool_json(verify_raw)
            results = verify_body.get("results")
            if not isinstance(results, list) or not results:
                raise SystemExit(f"Missing verify results: {verify_body!r}")
            if results[0].get("valid") is not True:
                raise SystemExit(f"Expected valid=True, got: {results[0]!r}")

            return names, excerpt, receipt_id


async def _assert_narrow_tools(config_path: Path) -> list[str]:
    params = server.server_parameters(config_path)
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            narrow_tools = server.wrap_mcp_tools(
                session,
                listed.tools,
                allowed_tools=server.NARROW_TOOLS,
            )
            names = sorted(tool.name for tool in narrow_tools)
            if names != NARROW_TOOLS:
                raise SystemExit(f"Expected narrow tools {NARROW_TOOLS}, got {names}")
            return names


async def _assert_audit_unavailable(config_path: Path, work_dir: Path) -> None:
    blocked = _write_blocked_audit_config(config_path, work_dir)
    params = server.server_parameters(blocked)
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            by_name = {
                tool.name: tool
                for tool in server.wrap_mcp_tools(session, listed.tools)
            }
            try:
                response = await by_name["knolo_search"].acall(
                    query="refunds",
                    limit=1,
                )
            except RuntimeError as exc:
                if "AUDIT_UNAVAILABLE" in str(exc):
                    return
                raise SystemExit(
                    f"Expected AUDIT_UNAVAILABLE RuntimeError, got: {exc!r}"
                ) from exc
            if "AUDIT_UNAVAILABLE" not in str(response):
                raise SystemExit(
                    f"Expected AUDIT_UNAVAILABLE error, got response: {response!r}"
                )


async def main() -> None:
    if server.PUBLISHED_PACKAGE != "@knolo/mcp@0.2.7":
        raise SystemExit(f"Unexpected package pin: {server.PUBLISHED_PACKAGE!r}")
    _assert_relative_config_rejected()

    with _ensure_smoke_environment() as (config_path, work_dir):
        tools, excerpt, receipt_id = await _assert_search_and_verify(config_path)
        narrow = await _assert_narrow_tools(config_path)
        await _assert_audit_unavailable(config_path, work_dir)

        _assert_cli_fails_closed(str(work_dir / "missing-knolo-mcp.json"))
        _assert_cli_fails_closed("relative/knolo-mcp.json")
        _assert_cli_fails_closed(
            str(_write_tampered_sha_config(config_path, work_dir)),
            expected_text="IMAGE_INVALID",
        )
        _assert_cli_fails_closed(
            str(_write_tampered_state_root_config(config_path, work_dir)),
            expected_text="IMAGE_INVALID",
        )
        _assert_cli_fails_closed(
            str(_write_tampered_image_bytes_config(config_path, work_dir)),
            expected_text="IMAGE_INVALID",
        )

        json.dump(
            {
                "ok": True,
                "host": "dspy",
                "package": server.PUBLISHED_PACKAGE,
                "tools": tools,
                "narrowTools": narrow,
                "excerpt": excerpt,
                "receiptId": receipt_id,
                "verified": True,
                "auditUnavailableChecked": True,
                "tamperedDigestFailedClosed": True,
                "modelCalled": False,
            },
            sys.stdout,
        )
        sys.stdout.write("\n")


if __name__ == "__main__":
    asyncio.run(main())
