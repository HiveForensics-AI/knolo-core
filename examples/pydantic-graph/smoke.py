"""Offline smoke test for the Pydantic Graph + @knolo/mcp@0.2.7 workflow.

Usage:
    python examples/pydantic-graph/smoke.py
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
MCP_BIN = REPO_ROOT / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"
DEMO_DIR = REPO_ROOT / "examples" / "glama"

if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import graph  # noqa: E402
from mcp import ClientSession, StdioServerParameters  # noqa: E402
from mcp.client.stdio import stdio_client  # noqa: E402


def _node_executable() -> str:
    found = shutil.which("node")
    if not found:
        raise SystemExit("node executable not found on PATH")
    return found


def _assert_validation_guards() -> None:
    for bad_limit in (True, False, 0, -1, -0.0, float("nan"), float("inf"), 1.5, 51, "3", None):
        try:
            graph.validate_limit(bad_limit)
        except ValueError:
            pass
        else:
            raise SystemExit(f"validate_limit unexpectedly accepted {bad_limit!r}")

    for bad_path in ("", "  ", "./knolo-mcp.json", "relative/path.json", "/abs/bad\x00.json"):
        try:
            graph.validate_config_path(bad_path)
        except ValueError:
            pass
        else:
            raise SystemExit(f"validate_config_path unexpectedly accepted {bad_path!r}")


def _assert_fail_closed_startup(tmp_root: Path, pins: dict[str, str], node_bin: str) -> None:
    audit_dir = tmp_root / "fail-audit"
    audit_dir.mkdir(parents=True, exist_ok=True)

    # 1. Missing config
    missing = subprocess.run(
        [node_bin, str(MCP_BIN), "--config", str(tmp_root / "missing.json")],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if missing.returncode == 0 or missing.stdout != "":
        raise SystemExit(f"missing config did not fail closed: rc={missing.returncode}")

    # 2. Relative config
    relative = subprocess.run(
        [node_bin, str(MCP_BIN), "--config", "./knolo-mcp.json"],
        cwd=str(tmp_root),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if relative.returncode == 0 or relative.stdout != "":
        raise SystemExit(f"relative config did not fail closed: rc={relative.returncode}")

    # 3. Tampered sha256 pin
    bad_hash_cfg = tmp_root / "bad-hash.json"
    bad_hash_cfg.write_text(
        json.dumps(
            {
                "agentId": "pydantic-graph",
                "auditDir": str(audit_dir),
                "mounts": [
                    {
                        "id": "glama-demo",
                        "path": str(DEMO_DIR / "demo.v5"),
                        "sha256": "0" * 64,
                        "stateRoot": pins["stateRoot"],
                        "policyPath": str(DEMO_DIR / "policy.json"),
                        "agents": ["pydantic-graph"],
                        "principal": "mcp:reader",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    bad_hash = subprocess.run(
        [node_bin, str(MCP_BIN), "--config", str(bad_hash_cfg)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if bad_hash.returncode == 0 or "IMAGE_INVALID" not in (bad_hash.stderr + bad_hash.stdout):
        raise SystemExit(f"tampered sha256 did not report IMAGE_INVALID: {bad_hash.stderr!r}")

    # 4. Tampered stateRoot pin
    bad_state_cfg = tmp_root / "bad-state.json"
    bad_state_cfg.write_text(
        json.dumps(
            {
                "agentId": "pydantic-graph",
                "auditDir": str(audit_dir),
                "mounts": [
                    {
                        "id": "glama-demo",
                        "path": str(DEMO_DIR / "demo.v5"),
                        "sha256": pins["sha256"],
                        "stateRoot": "sha256-" + ("0" * 64),
                        "policyPath": str(DEMO_DIR / "policy.json"),
                        "agents": ["pydantic-graph"],
                        "principal": "mcp:reader",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    bad_state = subprocess.run(
        [node_bin, str(MCP_BIN), "--config", str(bad_state_cfg)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if bad_state.returncode == 0 or "IMAGE_INVALID" not in (bad_state.stderr + bad_state.stdout):
        raise SystemExit(f"tampered stateRoot did not report IMAGE_INVALID: {bad_state.stderr!r}")

    # 5. Tampered image bytes
    tampered_img = tmp_root / "tampered.v5"
    raw = bytearray((DEMO_DIR / "demo.v5").read_bytes())
    raw[-1] ^= 0x01
    tampered_img.write_bytes(bytes(raw))
    bad_bytes_cfg = tmp_root / "bad-bytes.json"
    bad_bytes_cfg.write_text(
        json.dumps(
            {
                "agentId": "pydantic-graph",
                "auditDir": str(audit_dir),
                "mounts": [
                    {
                        "id": "glama-demo",
                        "path": str(tampered_img),
                        "sha256": pins["sha256"],
                        "stateRoot": pins["stateRoot"],
                        "policyPath": str(DEMO_DIR / "policy.json"),
                        "agents": ["pydantic-graph"],
                        "principal": "mcp:reader",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    bad_bytes = subprocess.run(
        [node_bin, str(MCP_BIN), "--config", str(bad_bytes_cfg)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if bad_bytes.returncode == 0 or "IMAGE_INVALID" not in (bad_bytes.stderr + bad_bytes.stdout):
        raise SystemExit(f"tampered image bytes did not report IMAGE_INVALID: {bad_bytes.stderr!r}")


async def _assert_audit_unavailable(base_config: dict, tmp_root: Path, node_bin: str) -> None:
    blocker = tmp_root / "not-a-dir"
    blocker.write_text("blocked\n", encoding="utf-8")
    blocked_cfg = dict(base_config)
    blocked_cfg["auditDir"] = str(blocker / "audit")
    blocked_cfg_path = tmp_root / "blocked-audit.json"
    blocked_cfg_path.write_text(json.dumps(blocked_cfg, indent=2) + "\n", encoding="utf-8")

    params = StdioServerParameters(
        command=node_bin,
        args=[str(MCP_BIN), "--config", str(blocked_cfg_path)],
    )
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            res = await session.call_tool(
                "knolo_search", {"query": "enterprise refunds", "limit": 2}
            )
            text = " ".join(getattr(item, "text", "") for item in (res.content or []))
            is_err = bool(getattr(res, "isError", False) or getattr(res, "is_error", False))
            if not is_err or "AUDIT_UNAVAILABLE" not in text:
                raise SystemExit(f"unwritable auditDir did not fail closed: is_err={is_err} text={text!r}")
            if "Annual enterprise refunds" in text:
                raise SystemExit("unwritable auditDir leaked search hit")


async def main() -> None:
    _assert_validation_guards()
    pins = json.loads((DEMO_DIR / "pins.json").read_text(encoding="utf-8", errors="strict"))
    node_bin = _node_executable()

    with tempfile.TemporaryDirectory(prefix="knolo-pydantic-graph-") as tmp_dir:
        tmp_root = Path(tmp_dir)
        _assert_fail_closed_startup(tmp_root, pins, node_bin)

        env_cfg = os.environ.get("KNOLO_MCP_CONFIG")
        orig_cmd = os.environ.get("KNOLO_MCP_COMMAND")
        orig_args = os.environ.get("KNOLO_MCP_ARGS")
        try:
            if env_cfg:
                config_path = graph.validate_config_path(env_cfg)
                base_config = json.loads(config_path.read_text(encoding="utf-8", errors="strict"))
            else:
                audit_dir = tmp_root / "audit"
                audit_dir.mkdir(parents=True, exist_ok=True)
                base_config = {
                    "agentId": "pydantic-graph",
                    "auditDir": str(audit_dir),
                    "mounts": [
                        {
                            "id": "glama-demo",
                            "path": str(DEMO_DIR / "demo.v5"),
                            "sha256": pins["sha256"],
                            "stateRoot": pins["stateRoot"],
                            "policyPath": str(DEMO_DIR / "policy.json"),
                            "agents": ["pydantic-graph"],
                            "principal": "mcp:reader",
                        }
                    ],
                }
                config_path = tmp_root / "knolo-mcp.json"
                config_path.write_text(json.dumps(base_config, indent=2) + "\n", encoding="utf-8")
                os.environ["KNOLO_MCP_COMMAND"] = node_bin
                os.environ["KNOLO_MCP_ARGS"] = json.dumps([str(MCP_BIN)])

            outcome = await graph.run_verified_retrieval(
                config_path, "enterprise refunds", limit=3
            )
            if "Annual enterprise refunds are available within 30 days." not in outcome.passage:
                raise SystemExit(f"unexpected passage: {outcome.passage!r}")
            await _assert_audit_unavailable(base_config, tmp_root, node_bin)

            print(
                json.dumps(
                    {
                        "ok": True,
                        "host": "pydantic-graph",
                        "tools": outcome.tools,
                        "imageId": outcome.image_id,
                        "objectId": outcome.object_id,
                        "receiptId": outcome.receipt_id,
                        "verified": True,
                        "usingPydanticGraph": outcome.using_pydantic_graph,
                        "tamperedDigestFailedClosed": True,
                        "auditUnavailableFailedClosed": True,
                        "modelCalled": False,
                    },
                    indent=2,
                )
            )
        finally:
            if orig_cmd is None:
                os.environ.pop("KNOLO_MCP_COMMAND", None)
            else:
                os.environ["KNOLO_MCP_COMMAND"] = orig_cmd
            if orig_args is None:
                os.environ.pop("KNOLO_MCP_ARGS", None)
            else:
                os.environ["KNOLO_MCP_ARGS"] = orig_args


if __name__ == "__main__":
    asyncio.run(main())
