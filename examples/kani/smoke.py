# SPDX-License-Identifier: Apache-2.0
import asyncio
import json
import os
import subprocess
import tempfile
from pathlib import Path
from contextlib import AsyncExitStack
from mcp.shared.exceptions import McpError
from mcp.types import CONNECTION_CLOSED
from kani import Kani
from kani.engines.base import BaseEngine
from kani.mcp import tools_from_mcp_servers
from mcp import StdioServerParameters


class OfflineEngine(BaseEngine):
    max_context_size = 4096

    def prompt_len(self, *args, **kwargs):
        raise AssertionError("No prompts expected")

    async def predict(self, *args, **kwargs):
        raise AssertionError("No model calls expected")


async def expect_rejection(opening):
    """Only the pinned SDK's initialization failure qualifies."""
    try:
        await opening
    except McpError as error:
        if error.error.code != CONNECTION_CLOSED or str(error) != "Connection closed":
            raise
        return
    raise AssertionError("unexpectedly initialized with wrong pin")


async def session(args, root, *, bad_pin=False):
    server = StdioServerParameters(command="node", args=args)
    async with AsyncExitStack() as stack:
        opening = stack.enter_async_context(tools_from_mcp_servers([server]))
        if bad_pin:
            await expect_rejection(opening)
            return
        functions = await opening
        agent = Kani(OfflineEngine(), functions=functions)

        async def invoke(name, **kwargs):
            value = await agent.functions[name](**kwargs)
            return json.loads(value)

        await exercise(set(agent.functions), invoke, root)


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
            bad_pin = path != config
            asyncio.run(session(args, root, bad_pin=bad_pin))
            if bad_pin:
                rejected = subprocess.run(
                    ["node", SERVER, "--config", path],
                    input="",
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                assert (
                    rejected.returncode == 1
                    and "IMAGE_INVALID" in rejected.stderr
                    and "does not match its SHA-256 pin" in rejected.stderr
                ), rejected.stderr
                print("Wrong pin rejected")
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
