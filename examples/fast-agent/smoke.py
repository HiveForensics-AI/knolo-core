"""Read a pinned result with fast-agent, then replay its receipt offline."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fast_agent.config import MCPSettings, load_yaml_mapping
from fast_agent.mcp.client_callback_runtime import MCPClientCallbackRuntime
from fast_agent.mcp.client_gateway import open_request_scoped_client

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PREPARE = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
SERVER = ROOT / "packages/mcp/bin/knolo-mcp.mjs"
CLI = ROOT / "packages/cli/bin/knolo.mjs"


def node(script: Path, *args: str | Path) -> str:
    return subprocess.check_output(
        ["node", str(script), *map(str, args)], encoding="utf-8"
    ).strip()


def check(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


async def read(config: Path, mount: dict) -> str:
    env = {"KNOLO_MCP_SERVER": str(SERVER), "KNOLO_MCP_CONFIG": str(config)}
    with patch.dict(os.environ, env):
        settings = load_yaml_mapping(HERE / "fast-agent.yaml")
    server = MCPSettings.model_validate(settings["mcp"]).servers["knolo"]
    check(server.transport == "stdio" and server.command == "node", "stdio server")
    check(server.args == [str(SERVER), "--config", str(config)], "stdio argv")
    callbacks = MCPClientCallbackRuntime(server_name="knolo", server_config=server)
    async with open_request_scoped_client(
        server_name="knolo",
        config=server,
        callback_runtime=callbacks,
        trigger_oauth=False,
    ) as client:

        async def call(name: str, **arguments: object) -> dict:
            result = await client.call_tool(name, arguments)
            check(not result.is_error, f"{name} failed: {result.content!r}")
            return json.loads(result.content[0].text)

        names = sorted(tool.name for tool in (await client.list_tools()).tools)
        expected = ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"]
        check(names == expected, f"unexpected fixture tools: {names}")

        [status] = (await call("knolo_status"))["mounts"]
        check(status["status"] == "ready" and status["imageId"] == mount["id"], "mount")
        [pin] = (await call("knolo_verify"))["results"]
        check(pin["valid"] and pin["byteSha256"] == mount["sha256"], "image digest")
        check(
            pin["stateRoot"] == mount["stateRoot"] == status["stateRoot"],
            "state root",
        )

        search = await call("knolo_search", query="enterprise refunds", limit=4)
        [hit], [receipt] = search["hits"], search["receipts"]
        for key in ("imageId", "stateRoot", "planRoot", "resultRoot", "receiptId"):
            check(hit[key] == receipt[key], f"search receipt mismatch: {key}")
        check(hit["receiptId"].startswith("qr_"), "query receipt")
        check(
            hit["imageId"] == mount["id"] and hit["stateRoot"] == pin["stateRoot"],
            "hit pin",
        )

        # Carry the search pin into the read. An object ID by itself is insufficient.
        ref = {key: hit[key] for key in ("imageId", "objectId", "stateRoot")}
        doc = await call("knolo_get", **ref)
        check(all(doc[key] == value for key, value in ref.items()), "read identity")
        check(doc["content"] == hit["excerpt"], "fixture excerpt")
        check("Annual enterprise refunds" in doc["content"], "wrong fixture chunk")

        stale = {**ref, "stateRoot": "sha256-" + "0" * 64}
        rejected = await client.call_tool("knolo_get", stale)
        check(
            rejected.is_error and "STATE_ROOT_MISMATCH" in rejected.content[0].text,
            "a read with a different root must fail",
        )
        return hit["receiptId"]


def replay(config: Path, mount: dict, receipt_id: str) -> dict:
    bundle = config.parent / "query.receipt.json"
    node(CLI, "receipt", "export", receipt_id, "--config", config, "--out", bundle)
    args = [bundle, "--pack", mount["path"]]
    proof = json.loads(node(CLI, "receipt", "verify", *args))
    check(proof["ok"] and proof["receiptId"] == receipt_id, "receipt verification")
    check(
        proof["integrity"] == "record-and-replay" and proof["decision"] == "allow",
        "receipt replay",
    )
    citation = json.loads(node(CLI, "receipt", "cite", *args))
    check(citation["version"] == "knolo-verified-answer-v1", "citation version")
    digest = "sha256-" + sha256(bundle.read_bytes()).hexdigest()
    check(citation["bundleSha256"] == digest, "cited bundle")
    check(citation["pack"]["byteSha256"] == mount["sha256"], "cited bytes")
    check(citation["pack"]["stateRoot"] == mount["stateRoot"], "cited state")
    return {
        "receiptId": receipt_id,
        "integrity": proof["integrity"],
        "citation": citation,
    }


def main() -> None:
    with TemporaryDirectory(prefix="knolo fast-agent ") as tmp:
        config = Path(node(PREPARE, tmp))
        [mount] = json.loads(config.read_text(encoding="utf-8"))["mounts"]
        receipt_id = asyncio.run(read(config, mount))
        print(json.dumps(replay(config, mount, receipt_id), indent=2))


if __name__ == "__main__":
    main()
