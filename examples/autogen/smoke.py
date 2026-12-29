"""Offline smoke test for the AutoGen / AG2 Knolo integration.

Verifies BOTH integration paths with zero live LLM calls and zero network:
1. Pinned Python V5 runtime path (PinnedKnoloToolkit over packages/core-python):
   status, verify, search, get, plus fail-closed rejection on relative path,
   tampered SHA-256 pin, tampered stateRoot pin, and corrupted .v5 bytes.
2. @knolo/mcp@0.2.7 stdio path (AutoGen StdioServerParams contract):
   validates mcp.json, verifies fail-closed startup on missing config, relative
   config, tampered SHA-256 pin, and tampered .v5 bytes, runs initialize,
   tools/list, knolo_status, knolo_verify, knolo_search (+ openclaw-knolo-query-v1
   receipt check), knolo_get, and confirms unwritable auditDir returns
   AUDIT_UNAVAILABLE with no hits.

Usage: python examples/autogen/smoke.py
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
CORE_PYTHON_SRC = REPO_ROOT / "packages" / "core-python" / "src"
DEMO_DIR = REPO_ROOT / "examples" / "glama"
MCP_BIN = REPO_ROOT / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"

if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
if CORE_PYTHON_SRC.exists() and str(CORE_PYTHON_SRC) not in sys.path:
    sys.path.insert(0, str(CORE_PYTHON_SRC))

import agent
try:
    from . import server
except ImportError:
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


class StdioMcpClient:
    """Minimal stdlib JSON-RPC over stdio client for offline smoke tests."""

    def __init__(self, command: str, args: list[str], cwd: Path) -> None:
        self._proc = subprocess.Popen(
            [command, *args],
            cwd=str(cwd),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        self._next_id = 1

    def __enter__(self) -> "StdioMcpClient":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()

    def close(self) -> None:
        if self._proc.stdin is not None:
            try:
                self._proc.stdin.close()
            except OSError:
                pass
        if self._proc.poll() is None:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self._proc.kill()
                self._proc.wait(timeout=5)

    def notify(self, method: str, params: dict[str, Any] | None = None) -> None:
        assert self._proc.stdin is not None
        payload: dict[str, Any] = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            payload["params"] = params
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

    def request(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        assert self._proc.stdin is not None
        assert self._proc.stdout is not None
        req_id = self._next_id
        self._next_id += 1
        payload: dict[str, Any] = {
            "jsonrpc": "2.0",
            "id": req_id,
            "method": method,
        }
        if params is not None:
            payload["params"] = params
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

        while True:
            line = self._proc.stdout.readline()
            if not line:
                stderr_text = (
                    self._proc.stderr.read() if self._proc.stderr is not None else ""
                )
                raise SystemExit(
                    f"MCP server closed stdout while waiting for {method} (id={req_id}). stderr={stderr_text}"
                )
            trimmed = line.strip()
            if not trimmed.startswith("{"):
                continue
            msg = json.loads(trimmed)
            if isinstance(msg, dict) and msg.get("id") == req_id:
                return msg


def _extract_mcp_payload(response: dict[str, Any]) -> dict[str, Any]:
    if "error" in response:
        raise SystemExit(f"MCP error: {response['error']!r}")
    result = response.get("result")
    if not isinstance(result, dict):
        raise SystemExit(f"MCP response missing result: {response!r}")
    structured = result.get("structuredContent")
    if isinstance(structured, dict):
        return structured
    content = result.get("content")
    if isinstance(content, list):
        text = "\n".join(
            item.get("text", "")
            for item in content
            if isinstance(item, dict) and isinstance(item.get("text"), str)
        ).strip()
        if text:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
    raise SystemExit(f"MCP tool result had no JSON payload: {result!r}")


def _extract_mcp_text(response: dict[str, Any]) -> str:
    result = response.get("result")
    if not isinstance(result, dict):
        return ""
    content = result.get("content")
    if not isinstance(content, list):
        return ""
    return "\n".join(
        item.get("text", "")
        for item in content
        if isinstance(item, dict) and isinstance(item.get("text"), str)
    )


def verify_published_config() -> None:
    saved = json.loads((HERE / "mcp.json").read_text(encoding="utf-8"))
    if saved != server.published_mcp_config():
        raise SystemExit("mcp.json does not match server.published_mcp_config()")

    prev = os.environ.get("KNOLO_MCP_CONFIG")
    try:
        os.environ["KNOLO_MCP_CONFIG"] = "relative/knolo-mcp.json"
        try:
            server.mcp_config_path()
        except ValueError:
            pass
        else:
            raise SystemExit("Relative KNOLO_MCP_CONFIG must raise ValueError")
    finally:
        if prev is None:
            os.environ.pop("KNOLO_MCP_CONFIG", None)
        else:
            os.environ["KNOLO_MCP_CONFIG"] = prev


def verify_python_runtime_path(pins: dict[str, str], tmp_root: Path) -> dict[str, Any]:
    demo_path = (DEMO_DIR / "demo.v5").resolve()

    # Relative path must fail closed.
    try:
        agent.PinnedKnoloToolkit(
            Path("examples/glama/demo.v5"),
            pins["sha256"],
            pins["stateRoot"],
        )
    except ValueError:
        pass
    else:
        raise SystemExit("Relative image_path must fail closed")

    toolkit = agent.PinnedKnoloToolkit(
        image_path=demo_path,
        expected_sha256=pins["sha256"],
        expected_state_root=pins["stateRoot"],
        image_id="glama-demo",
    )

    callable_names = sorted(fn.__name__ for fn in toolkit.as_callables())
    if callable_names != EXPECTED_TOOLS:
        raise SystemExit(f"Unexpected toolkit callables: {callable_names!r}")

    # Verify AG2 tool registration adapter without requiring a live AG2 runtime.
    class _StubAg2Agent:
        def __init__(self) -> None:
            self.llm_tools: dict[str, Any] = {}
            self.exec_tools: dict[str, Any] = {}

        def register_for_llm(self, *, name: str, description: str) -> Any:
            def _decorator(fn: Any) -> Any:
                self.llm_tools[name] = (description, fn)
                return fn

            return _decorator

        def register_for_execution(self, *, name: str) -> Any:
            def _decorator(fn: Any) -> Any:
                self.exec_tools[name] = fn
                return fn

            return _decorator

    stub_caller = _StubAg2Agent()
    stub_executor = _StubAg2Agent()
    registered = sorted(
        agent.register_ag2_tools(stub_caller, stub_executor, toolkit)
    )
    if registered != EXPECTED_TOOLS:
        raise SystemExit(f"Unexpected AG2 registered tools: {registered!r}")
    if sorted(stub_caller.llm_tools) != EXPECTED_TOOLS:
        raise SystemExit("AG2 caller registration mismatch")
    if sorted(stub_executor.exec_tools) != EXPECTED_TOOLS:
        raise SystemExit("AG2 executor registration mismatch")

    # Reject invalid search limits (0, negative, bool, -0.0 float).
    for bad_limit in (0, -1, True, False, -0.0, 1.5):
        try:
            toolkit.knolo_search("enterprise refunds", limit=bad_limit)  # type: ignore[arg-type]
        except ValueError:
            pass
        else:
            raise SystemExit(f"knolo_search must reject invalid limit {bad_limit!r}")

    status = toolkit.knolo_status()
    if status["mounts"][0]["stateRoot"] != pins["stateRoot"]:
        raise SystemExit(f"Unexpected Python status: {status!r}")

    verified = toolkit.knolo_verify()
    if verified["results"][0]["valid"] is not True:
        raise SystemExit(f"Python verify failed: {verified!r}")

    search = toolkit.knolo_search("enterprise refunds", limit=3)
    hits = search["hits"]
    if len(hits) != 1:
        raise SystemExit(f"Expected 1 Python hit, got {hits!r}")
    hit = hits[0]
    if "Annual enterprise refunds" not in hit["excerpt"]:
        raise SystemExit(f"Unexpected Python excerpt: {hit['excerpt']!r}")
    if hit["stateRoot"] != pins["stateRoot"]:
        raise SystemExit(f"Unexpected Python stateRoot: {hit['stateRoot']!r}")

    got = toolkit.knolo_get(hit["objectId"], hit["stateRoot"])
    if "Annual enterprise refunds are available within 30 days." not in got["text"]:
        raise SystemExit(f"Unexpected Python knolo_get text: {got['text']!r}")

    # Mismatched state_root on knolo_get must fail closed.
    try:
        toolkit.knolo_get(hit["objectId"], "sha256-" + "0" * 64)
    except ValueError:
        pass
    else:
        raise SystemExit("knolo_get must fail closed on mismatched stateRoot")

    # Fail-closed tampered SHA-256 pin check.
    bad_sha_kit = agent.PinnedKnoloToolkit(
        image_path=demo_path,
        expected_sha256="0" * 64,
        expected_state_root=pins["stateRoot"],
    )
    try:
        bad_sha_kit.knolo_verify()
    except ValueError as err:
        if "IMAGE_INVALID" not in str(err):
            raise SystemExit(f"Unexpected error for tampered sha256: {err}")
    else:
        raise SystemExit("Tampered sha256 pin must fail closed")

    # Fail-closed tampered stateRoot pin check.
    bad_root_kit = agent.PinnedKnoloToolkit(
        image_path=demo_path,
        expected_sha256=pins["sha256"],
        expected_state_root="sha256-" + "f" * 64,
    )
    try:
        bad_root_kit.knolo_verify()
    except ValueError as err:
        if "IMAGE_INVALID" not in str(err):
            raise SystemExit(f"Unexpected error for tampered stateRoot: {err}")
    else:
        raise SystemExit("Tampered stateRoot pin must fail closed")

    # Fail-closed corrupted image bytes check.
    tampered_path = tmp_root / "tampered-py.v5"
    raw = bytearray(demo_path.read_bytes())
    raw[-1] ^= 0x01
    tampered_path.write_bytes(bytes(raw))
    tampered_kit = agent.PinnedKnoloToolkit(
        image_path=tampered_path.resolve(),
        expected_sha256=pins["sha256"],
        expected_state_root=pins["stateRoot"],
    )
    try:
        tampered_kit.knolo_search("enterprise refunds")
    except ValueError as err:
        if "IMAGE_INVALID" not in str(err):
            raise SystemExit(f"Unexpected error for tampered bytes: {err}")
    else:
        raise SystemExit("Tampered .v5 bytes must fail closed")

    return {
        "objectId": hit["objectId"],
        "stateRoot": hit["stateRoot"],
        "verified": True,
        "tamperedPinFailedClosed": True,
        "tamperedStateRootFailedClosed": True,
        "tamperedBytesFailedClosed": True,
    }


def verify_mcp_stdio_path(pins: dict[str, str], tmp_root: Path) -> dict[str, Any]:
    node_exe = shutil.which("node")
    if not node_exe:
        raise SystemExit("node executable is required on PATH for MCP stdio smoke")
    if not MCP_BIN.exists():
        raise SystemExit(
            f"Missing {MCP_BIN}. Build @knolo/core, @knolo/tools, and @knolo/mcp first."
        )

    audit_dir = tmp_root / "audit"
    audit_dir.mkdir(parents=True, exist_ok=True)
    demo_path = (DEMO_DIR / "demo.v5").resolve()
    policy_path = (DEMO_DIR / "policy.json").resolve()

    def write_cfg(name: str, *, image_path: Path, sha256: str, audit: Path) -> Path:
        cfg_path = (tmp_root / name).resolve()
        cfg = {
            "agentId": "autogen",
            "auditDir": str(audit),
            "mounts": [
                {
                    "id": "glama-demo",
                    "path": str(image_path),
                    "sha256": sha256,
                    "stateRoot": pins["stateRoot"],
                    "policyPath": str(policy_path),
                    "agents": ["autogen"],
                    "principal": "mcp:reader",
                }
            ],
        }
        cfg_path.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
        return cfg_path

    # 1. Missing config fails closed.
    missing = subprocess.run(
        [node_exe, str(MCP_BIN), "--config", str(tmp_root / "missing.json")],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if missing.returncode == 0:
        raise SystemExit("MCP server must fail closed on missing config")

    # 2. Relative config fails closed.
    relative = subprocess.run(
        [node_exe, str(MCP_BIN), "--config", "./knolo-mcp.json"],
        cwd=str(tmp_root),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if relative.returncode == 0:
        raise SystemExit("MCP server must fail closed on relative config path")

    # 3. Tampered SHA-256 pin fails closed.
    bad_pin_cfg = write_cfg(
        "knolo-mcp-bad-pin.json",
        image_path=demo_path,
        sha256="0" * 64,
        audit=audit_dir,
    )
    bad_pin = subprocess.run(
        [node_exe, str(MCP_BIN), "--config", str(bad_pin_cfg)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if bad_pin.returncode == 0:
        raise SystemExit("MCP server must fail closed on tampered sha256 pin")
    if "IMAGE_INVALID" not in f"{bad_pin.stdout}\n{bad_pin.stderr}":
        raise SystemExit(
            f"Expected IMAGE_INVALID on bad pin, got: {bad_pin.stdout} {bad_pin.stderr}"
        )

    # 4. Tampered image bytes with original pin fails closed.
    tampered_path = tmp_root / "tampered-mcp.v5"
    raw = bytearray(demo_path.read_bytes())
    raw[-1] ^= 0x01
    tampered_path.write_bytes(bytes(raw))
    bad_bytes_cfg = write_cfg(
        "knolo-mcp-bad-bytes.json",
        image_path=tampered_path.resolve(),
        sha256=pins["sha256"],
        audit=audit_dir,
    )
    bad_bytes = subprocess.run(
        [node_exe, str(MCP_BIN), "--config", str(bad_bytes_cfg)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if bad_bytes.returncode == 0:
        raise SystemExit("MCP server must fail closed on tampered .v5 bytes")
    if "IMAGE_INVALID" not in f"{bad_bytes.stdout}\n{bad_bytes.stderr}":
        raise SystemExit(
            f"Expected IMAGE_INVALID on tampered bytes, got: {bad_bytes.stdout} {bad_bytes.stderr}"
        )

    # 5. Live local stdio session (AutoGen StdioServerParams contract).
    valid_cfg = write_cfg(
        "knolo-mcp.json",
        image_path=demo_path,
        sha256=pins["sha256"],
        audit=audit_dir,
    )
    prev_cmd = os.environ.get("KNOLO_MCP_COMMAND")
    prev_args = os.environ.get("KNOLO_MCP_ARGS")
    try:
        os.environ["KNOLO_MCP_COMMAND"] = node_exe
        os.environ["KNOLO_MCP_ARGS"] = json.dumps([str(MCP_BIN)])
        params = server.stdio_params_dict(valid_cfg)
    finally:
        if prev_cmd is None:
            os.environ.pop("KNOLO_MCP_COMMAND", None)
        else:
            os.environ["KNOLO_MCP_COMMAND"] = prev_cmd
        if prev_args is None:
            os.environ.pop("KNOLO_MCP_ARGS", None)
        else:
            os.environ["KNOLO_MCP_ARGS"] = prev_args

    with StdioMcpClient(params["command"], params["args"], REPO_ROOT) as client:
        init = client.request(
            "initialize",
            {
                "protocolVersion": "2025-11-25",
                "capabilities": {},
                "clientInfo": {"name": "autogen-smoke", "version": "0.0.0"},
            },
        )
        if init.get("result", {}).get("serverInfo", {}).get("name") != "knolo":
            raise SystemExit(f"Unexpected MCP serverInfo: {init!r}")
        client.notify("notifications/initialized")

        listed = client.request("tools/list")
        tools_list = listed.get("result", {}).get("tools", [])
        tool_names = sorted(t["name"] for t in tools_list if isinstance(t, dict))
        if tool_names != EXPECTED_TOOLS:
            raise SystemExit(f"Unexpected MCP tools: {tool_names!r}")
        for gtool in GRAPH_TOOLS:
            if gtool in tool_names:
                raise SystemExit(f"Unexpected graph tool: {gtool}")

        status_body = _extract_mcp_payload(
            client.request("tools/call", {"name": "knolo_status", "arguments": {}})
        )
        if status_body["mounts"][0]["stateRoot"] != pins["stateRoot"]:
            raise SystemExit(f"Unexpected MCP status: {status_body!r}")

        verify_body = _extract_mcp_payload(
            client.request(
                "tools/call",
                {"name": "knolo_verify", "arguments": {"imageId": "glama-demo"}},
            )
        )
        if verify_body["results"][0]["valid"] is not True:
            raise SystemExit(f"MCP verify failed: {verify_body!r}")

        search_body = _extract_mcp_payload(
            client.request(
                "tools/call",
                {
                    "name": "knolo_search",
                    "arguments": {
                        "imageIds": ["glama-demo"],
                        "query": "enterprise refunds",
                        "limit": 3,
                    },
                },
            )
        )
        hits = search_body.get("hits", [])
        if len(hits) != 1:
            raise SystemExit(f"Expected 1 MCP hit, got {hits!r}")
        hit = hits[0]
        if "Annual enterprise refunds" not in str(hit.get("excerpt", "")):
            raise SystemExit(f"Unexpected MCP excerpt: {hit!r}")
        receipts = search_body.get("receipts", [])
        if not receipts or not str(receipts[0].get("receiptId", "")).startswith("qr_"):
            raise SystemExit(f"Missing qr_ receipt: {receipts!r}")
        receipt_id = receipts[0]["receiptId"]
        receipt_file = audit_dir / f"{receipt_id}.json"
        receipt_data = json.loads(receipt_file.read_text(encoding="utf-8"))
        if receipt_data.get("version") != "openclaw-knolo-query-v1":
            raise SystemExit(f"Unexpected receipt version: {receipt_data!r}")

        get_body = _extract_mcp_payload(
            client.request(
                "tools/call",
                {
                    "name": "knolo_get",
                    "arguments": {
                        "imageId": "glama-demo",
                        "objectId": hit["objectId"],
                        "stateRoot": hit["stateRoot"],
                    },
                },
            )
        )
        text_val = str(get_body.get("text") or get_body.get("content") or "")
        if "Annual enterprise refunds are available within 30 days." not in text_val:
            raise SystemExit(f"Unexpected MCP knolo_get output: {get_body!r}")

    # 6. Unwritable auditDir fails closed with AUDIT_UNAVAILABLE.
    blocker = tmp_root / "not-a-directory"
    blocker.write_text("blocked\n", encoding="utf-8")
    blocked_cfg = write_cfg(
        "knolo-mcp-blocked.json",
        image_path=demo_path,
        sha256=pins["sha256"],
        audit=blocker / "audit",
    )
    with StdioMcpClient(
        node_exe, [str(MCP_BIN), "--config", str(blocked_cfg)], REPO_ROOT
    ) as blocked_client:
        blocked_client.request(
            "initialize",
            {
                "protocolVersion": "2025-11-25",
                "capabilities": {},
                "clientInfo": {"name": "autogen-smoke-blocked", "version": "0.0.0"},
            },
        )
        blocked_client.notify("notifications/initialized")
        blocked_resp = blocked_client.request(
            "tools/call",
            {
                "name": "knolo_search",
                "arguments": {"query": "enterprise refunds", "limit": 2},
            },
        )
        blocked_text = _extract_mcp_text(blocked_resp)
        if "AUDIT_UNAVAILABLE" not in blocked_text:
            raise SystemExit(f"Expected AUDIT_UNAVAILABLE, got: {blocked_text!r}")
        if "Annual enterprise refunds" in blocked_text:
            raise SystemExit("AUDIT_UNAVAILABLE response must return no hits")

    return {
        "tools": tool_names,
        "objectId": hit["objectId"],
        "receiptId": receipt_id,
        "verified": True,
        "missingConfigFailedClosed": True,
        "relativeConfigFailedClosed": True,
        "tamperedPinFailedClosed": True,
        "tamperedBytesFailedClosed": True,
        "auditUnavailableFailedClosed": True,
    }


def main() -> None:
    verify_published_config()
    pins = json.loads((DEMO_DIR / "pins.json").read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix="knolo-autogen-smoke-") as tmp_dir:
        tmp_root = Path(tmp_dir)
        py_result = verify_python_runtime_path(pins, tmp_root)
        mcp_result = verify_mcp_stdio_path(pins, tmp_root)

    json.dump(
        {
            "ok": True,
            "host": "autogen",
            "pythonRuntime": py_result,
            "mcpStdio": mcp_result,
            "modelCalled": False,
        },
        sys.stdout,
        indent=2,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
