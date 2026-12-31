# SPDX-License-Identifier: Apache-2.0
import asyncio
import json
import os
import subprocess
import tempfile
from pathlib import Path
from agency_swarm import Agent
from agency_swarm.tools.mcp_manager import default_mcp_manager
from agents import RunContextWrapper, set_tracing_disabled
from agents.mcp import MCPServerStdio


async def session(args, root):
    set_tracing_disabled(True)
    server = MCPServerStdio(name="Knolo", params={"command": "node", "args": args})
    try:
        agent = await asyncio.to_thread(Agent, name="Reviewer", mcp_servers=[server])
        functions = {tool.name: tool for tool in agent.tools}
        assert not agent.mcp_servers

        async def invoke(name, **kwargs):
            value = await functions[name].on_invoke_tool(
                RunContextWrapper(context=None), json.dumps(kwargs)
            )
            return json.loads(value["text"])

        await exercise(set(functions), invoke, root)
    finally:
        await default_mcp_manager.shutdown()


HERE = Path(__file__).resolve().parent
SERVER = os.getenv("MCP_BIN", str(HERE.parents[1] / "packages/mcp/bin/knolo-mcp.mjs"))
TOOLS = {"knolo_status", "knolo_verify", "knolo_search", "knolo_get"}


async def exercise(names, invoke, root):
    assert names == TOOLS, names
    status = await invoke("knolo_status")
    assert status["mounts"][0]["stateRoot"] == root
    verified = await invoke("knolo_verify", imageId="skills")
    assert verified["results"][0]["valid"] is True
    result = await invoke("knolo_search", query="DX619", limit=1)
    (hit,) = result["hits"]
    assert (
        hit["objectId"]
        == "sha256-ebc4ada5dbd6350d7b0460d70fe90a8a66f0972f5de57032e21d1fb1e63321be"
    )
    (receipt,) = result["receipts"]
    assert receipt["receiptId"].startswith("qr_")
    assert hit["receiptId"] == receipt["receiptId"]
    assert receipt["stateRoot"] == hit["stateRoot"] == root
    doc = await invoke(
        "knolo_get", imageId="skills", objectId=hit["objectId"], stateRoot=root
    )
    quote = "Dispatch note DX619 revision 2 requires a cobalt tag."
    assert quote in doc["content"] and quote in hit["excerpt"]
    assert quote.replace("cobalt", "silver") not in doc["content"]
    print(
        hit["objectId"], receipt["receiptId"], "quote matched, altered quote rejected"
    )


def main():
    with tempfile.TemporaryDirectory() as folder:
        home = Path(folder)
        subprocess.run(["node", HERE / "fixture.mjs", home], check=True)
        config = home / ".knolo/box/knolo-mcp-shared.json"
        root = json.loads(config.read_text())["mounts"][0]["stateRoot"]
        for path in (config, home / "bad.json", config):
            args = [
                "--import",
                (HERE / "pid.mjs").as_uri(),
                SERVER,
                "--config",
                str(path),
            ]
            try:
                asyncio.run(session(args, root))
            except Exception:
                if path == config:
                    raise
                rejected = subprocess.run(
                    ["node", SERVER, "--config", path],
                    input="",
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                assert (
                    rejected.returncode
                    and "does not match its SHA-256 pin" in rejected.stderr
                ), rejected.stderr
                print("Wrong pin rejected")
            else:
                assert path == config, "accepted wrong pin"
            pid_file = Path(str(path) + ".pid")
            pid = int(pid_file.read_text())
            pid_file.unlink()
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                print("Child exited", pid)
            else:
                raise RuntimeError(f"Server still running: {pid}")


if __name__ == "__main__":
    main()
