"""Exercise Jupyter AI's workspace settings and ACP session handoff without a model."""

import asyncio
import json
import logging
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from acp import PROTOCOL_VERSION, run_agent
from acp.schema import InitializeResponse, NewSessionResponse
from jupyter_ai_acp_client.default_acp_client import JaiAcpClient
from jupyter_ai_persona_manager import PersonaManager
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

HERE = Path(__file__).resolve().parent
PACKAGES = HERE.parents[1] / "packages"
NODE = shutil.which("node")
QUERY = "validation split"


class Chat:
    """Only the chat path is synthetic. Use Jupyter AI for lookup and parsing."""

    builtin_mcp_servers = ()
    log = logging.getLogger("smoke")
    get_chat_path = PersonaManager.get_chat_path
    get_chat_dir = PersonaManager.get_chat_dir
    get_dotjupyter_dir = PersonaManager.get_dotjupyter_dir
    get_mcp_settings = PersonaManager.get_mcp_settings

    def __init__(self, root, project):
        self.root_dir = str(root)
        self.chat = self
        self.path = Path(project, "analysis", "study.chat")
        (root / self.path.parent).mkdir(parents=True, exist_ok=True)

    def get_path(self):
        return str(self.path)


class Probe:
    """A deterministic ACP peer for initialize and session/new only."""

    async def initialize(self, **kwargs):
        return InitializeResponse(protocolVersion=PROTOCOL_VERSION)

    async def new_session(self, cwd, mcp_servers=None, **kwargs):
        work = Path(cwd).parent
        if not mcp_servers:
            return NewSessionResponse(sessionId="no-tools")
        (server,) = mcp_servers
        expected = PACKAGES / "mcp/bin/knolo-mcp.mjs"
        if (
            server.name != "knolo"
            or not Path(server.command).samefile(NODE)
            or server.args != [str(expected), "--config", str(work / "knolo-mcp.json")]
            or server.env
        ):
            raise ValueError("Unexpected workspace MCP launch settings")
        params = StdioServerParameters(
            command=server.command, args=server.args, cwd=cwd
        )
        async with (
            stdio_client(params) as (reader, writer),
            ClientSession(reader, writer) as client,
        ):
            await client.initialize()
            tools = await client.list_tools()
            if "knolo_search" not in {t.name for t in tools.tools}:
                raise ValueError("Missing knolo_search")
            result = await client.call_tool(
                "knolo_search", {"imageId": "methods", "query": QUERY}
            )
            if result.isError:
                raise ValueError("Search failed")
            body = result.structuredContent or json.loads(result.content[0].text)
            (hit,) = body["hits"]
            (receipt,) = body["receipts"]
            return NewSessionResponse(
                sessionId=receipt["receiptId"], _meta={"excerpt": hit["excerpt"]}
            )


def receipt(*args):
    return subprocess.run(
        [NODE, PACKAGES / "cli/bin/knolo.mjs", "receipt", *args],
        check=False,
        capture_output=True,
        text=True,
        timeout=20,
    )


async def check(root):
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        str(HERE / "smoke.py"),
        "--probe",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )
    try:
        client = JaiAcpClient(
            agent_subprocess=process, event_loop=asyncio.get_running_loop()
        )
        for project, unit in [("weather", "station"), ("astronomy", "telescope")]:
            result = await client.create_session(Chat(root, project))
            directory = root / project
            bundle = directory / "receipt.json"
            assert result.field_meta["excerpt"] == (
                f"Validation split: hold out every observation from the same {unit} together."
            )
            assert result.session_id.startswith("qr_")
            receipt(
                "export",
                result.session_id,
                "--config",
                directory / "knolo-mcp.json",
                "--out",
                bundle,
            ).check_returncode()
            verified = receipt("verify", bundle, "--pack", directory / "methods.v5")
            verified.check_returncode()
            report = json.loads(verified.stdout)
            assert report["ok"] and report["receiptId"] == result.session_id
            cited = receipt("cite", bundle, "--pack", directory / "methods.v5")
            cited.check_returncode()
            pin = json.loads(cited.stdout)["pack"]
            mount = json.loads(
                (directory / "knolo-mcp.json").read_text(encoding="utf-8")
            )["mounts"][0]
            assert pin == {
                "byteSha256": mount["sha256"],
                "stateRoot": mount["stateRoot"],
            }
            print(project, unit, result.session_id, "verified", pin["stateRoot"])

        empty = await client.create_session(Chat(root, "unconfigured"))
        assert empty.session_id == "no-tools"
        wrong = receipt(
            "verify",
            root / "weather/receipt.json",
            "--pack",
            root / "astronomy/methods.v5",
        )
        assert wrong.returncode != 0 and "pack byte digest mismatch" in wrong.stderr, (
            wrong
        )
        print("Unconfigured chat received no tools. Wrong image rejected.")
    finally:
        process.stdin.close()
        try:
            await asyncio.wait_for(process.wait(), timeout=5)
        except TimeoutError:
            process.kill()
            await process.wait()
            raise


if __name__ == "__main__":
    if sys.argv[1:] == ["--probe"]:
        asyncio.run(run_agent(Probe()))
    else:
        if not NODE or not __debug__:
            raise SystemExit("Run Python without -O and put Node.js on PATH")
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve() / "study workspaces \u661f"
            subprocess.run([NODE, HERE / "prepare.mjs", root], check=True)
            asyncio.run(asyncio.wait_for(check(root), timeout=90))
