"""A PocketFlow subflow that hands off a replayed Knolo reference, never raw hits."""

import asyncio
import hashlib
import json
import re
import subprocess
import tempfile
import unicodedata
from contextlib import asynccontextmanager
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from pocketflow import AsyncFlow, AsyncNode

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "packages/cli/bin/knolo.mjs"


class Search(AsyncNode):
    def __init__(self, session: ClientSession, image_id: str):
        super().__init__()
        self.session = session
        self.image_id = image_id

    async def prep_async(self, shared):
        # A shared store may be reused, including after a failed tool call.
        shared.pop("citation", None)
        shared.pop("_pending", None)
        return " ".join(unicodedata.normalize("NFKC", shared["query"]).split())

    async def exec_async(self, query):
        result = await self.session.call_tool(
            "knolo_search",
            {"imageIds": [self.image_id], "query": query, "limit": 2},
            read_timeout_seconds=15,
        )
        if result.is_error or not result.structured_content:
            raise RuntimeError("Knolo search failed")
        # The tool's excerpt is not the input to the next node. Replay decides.
        (receipt,) = result.structured_content["receipts"]
        receipt_id = receipt["receiptId"]
        if not re.fullmatch(r"qr_[a-f0-9]{24}", receipt_id):
            raise ValueError("Invalid query receipt ID")
        return receipt_id

    async def post_async(self, shared, query, receipt_id):
        shared["_pending"] = (query, receipt_id)


def receipt(*args):
    completed = subprocess.run(
        ["node", CLI, "receipt", *args],
        check=True,
        capture_output=True,
        timeout=20,
    )
    return json.loads(completed.stdout)


def replay(config, mount, query, receipt_id):
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "query.json"
        receipt("export", receipt_id, "--config", config, "--redact", "--out", path)
        # cite replays the exported query against the local V5 image.
        proof = receipt("cite", path, "--pack", mount["path"])
        raw = path.read_bytes()

    bundle = json.loads(raw)
    record = bundle["receipt"]
    expected = {"byteSha256": mount["sha256"], "stateRoot": mount["stateRoot"]}
    if (
        proof["bundleSha256"] != "sha256-" + hashlib.sha256(raw).hexdigest()
        or proof["pack"] != expected
        or bundle["principal"] != mount["principal"]
        or record["imageId"] != mount["id"]
        or record["receiptId"] != receipt_id
        or record["query"] != query
        or record["queryResult"]["plan"]["limit"] != 2
    ):
        raise ValueError("Receipt does not match this search and mount")

    spans = record["returned"]
    if not spans:
        return "no_match", None
    if record["match"] != "all" or len(spans) != 1 or record["hitCount"] != 1:
        return "clarify", None
    return "cite", {"receiptId": receipt_id, "span": spans[0], "proof": proof}


class Replay(AsyncNode):
    def __init__(self, config: Path, mount: dict):
        super().__init__()
        self.config = config
        self.mount = mount

    async def prep_async(self, shared):
        return shared.pop("_pending")

    async def exec_async(self, pending):
        return await asyncio.to_thread(replay, self.config, self.mount, *pending)

    async def post_async(self, shared, pending, decision):
        action, citation = decision
        if citation is not None:
            shared["citation"] = citation
        return action


def build_flow(session: ClientSession, config: Path) -> AsyncFlow:
    """Use the single trusted local mount in the support fixture."""
    (mount,) = json.loads(config.read_text(encoding="utf-8"))["mounts"]
    if not Path(mount["path"]).is_absolute():
        raise ValueError("Use an absolute local image path")
    search = Search(session, mount["id"])
    search >> Replay(config, mount)
    return AsyncFlow(start=search)


@asynccontextmanager
async def connect(config: Path):
    """Keep one local MCP session open for the life of the subflow."""
    if not config.is_absolute():
        raise ValueError("Use an absolute config path")
    server = StdioServerParameters(
        command="node",
        args=[str(ROOT / "packages/mcp/bin/knolo-mcp.mjs"), "--config", str(config)],
    )
    async with (
        stdio_client(server) as (reader, writer),
        ClientSession(reader, writer) as session,
    ):
        await session.initialize()
        yield build_flow(session, config)
