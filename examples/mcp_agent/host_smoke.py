"""Exercise the actual mcp-agent host and the helper against the local Node server."""

from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml
from mcp_agent.agents.agent import Agent
from mcp_agent.app import MCPApp

from mcp_agent_app import list_tools
from mcp_agent_smoke import assert_search, search_body
from server import published_mcp_config

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
EXPECTED = {f"knolo_knolo_{op}" for op in ("get", "search", "status", "verify")}


def check_names(names: list[str]) -> None:
    if len(names) != len(EXPECTED) or set(names) != EXPECTED:
        raise AssertionError(names)


async def check_host(settings: Path, config: Path) -> str:
    async with MCPApp(name="knolo_host_check", settings=str(settings)).run():
        tools = await list_tools("knolo")
        check_names([tool.name for tool in tools])
        async with Agent(
            name="reader", instruction="Look up a policy.", server_names=["knolo"]
        ) as agent:
            result = await agent.call_tool(
                "knolo_knolo_search", {"query": "enterprise refunds", "limit": 4}
            )
            _, receipt_id = assert_search(config, search_body(result))
            return receipt_id


def run() -> None:
    node = shutil.which("node")
    if node is None:
        raise RuntimeError("Install Node and build @knolo/core and @knolo/mcp first.")
    server = ROOT / "packages/mcp/bin/knolo-mcp.mjs"
    fixture = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
    with tempfile.TemporaryDirectory(prefix="Knolo host ") as tmp:
        path = Path(tmp)
        config = subprocess.check_output(
            [node, str(fixture), str(path / "fixture")], text=True, timeout=30
        ).strip()
        if not Path(config).is_file():
            raise RuntimeError("The fixture did not produce a configuration file.")
        # Check the published pin before replacing it with the local server.
        settings = path / "mcp_agent.config.yaml"
        sample = yaml.safe_load((HERE / settings.name).read_text(encoding="utf-8"))
        if sample["mcp"]["servers"] != published_mcp_config()["mcpServers"]:
            raise AssertionError("mcp_agent.config.yaml does not match the published pin")
        sample["logger"]["level"] = "warning"
        sample["mcp"]["servers"]["knolo"] = {
            "command": node,
            "args": [str(server), "--config", config],
        }
        settings.write_text(yaml.safe_dump(sample), encoding="utf-8")
        app = path / "mcp_agent_app.py"
        shutil.copyfile(HERE / app.name, app)
        # An unrelated working directory catches config resolution regressions.
        output = subprocess.check_output(
            [sys.executable, str(app)], cwd=ROOT, text=True, timeout=60
        )
        names = [s.strip() for s in output.splitlines() if s.strip().startswith("knolo_")]
        check_names(names)
        receipt = asyncio.run(
            asyncio.wait_for(check_host(settings, Path(config)), timeout=60)
        )
        summary = {"tools": sorted(names), "receiptId": receipt, "modelCalled": False}
        print(json.dumps(summary))


if __name__ == "__main__":
    run()
