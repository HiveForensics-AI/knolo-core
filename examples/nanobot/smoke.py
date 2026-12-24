"""Exercise nanobot's own MCP registry against the local Knolo fixture."""

from __future__ import annotations

import argparse
import asyncio
import json
import shutil
import subprocess
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from nanobot.agent.tools.mcp import connect_mcp_servers
from nanobot.agent.tools.registry import ToolRegistry
from nanobot.config.schema import ToolsConfig

TOOLS = ["knolo_search", "knolo_get", "knolo_verify", "knolo_status"]
PREFIX = "mcp_knolo_"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise RuntimeError(message)


@asynccontextmanager
async def registry_for(config: Path, node: str, server: Path):
    # Parse exactly the same camelCase shape as ~/.nanobot/config.json.
    settings = ToolsConfig.model_validate({
        "mcpServers": {"knolo": {
            "type": "stdio",
            "command": node,
            "args": [str(server), "--config", str(config)],
            "enabledTools": TOOLS,
            "toolTimeout": 30,
        }},
    })
    registry = ToolRegistry()
    connections = await connect_mcp_servers(settings.mcp_servers, registry)
    try:
        require(set(connections) == {"knolo"}, "nanobot failed to connect to Knolo")
        require(set(registry.tool_names) == {PREFIX + t for t in TOOLS},
                "unexpected nanobot tool registration")
        yield registry
    finally:
        for connection in connections.values():
            await connection.aclose()


async def call(registry: ToolRegistry, name: str, arguments: dict) -> dict:
    result = await registry.execute(PREFIX + name, arguments)
    require(not getattr(result, "is_error", False), f"{name}: {result}")
    body = json.loads(result)
    require(isinstance(body, dict), f"{name} did not return a JSON object")
    return body


async def expect_error(registry: ToolRegistry, name: str, arguments: dict, code: str) -> None:
    result = await registry.execute(PREFIX + name, arguments)
    require(getattr(result, "is_error", False) and code in str(result),
            f"{name} did not fail with {code}: {result}")


async def main(config_path: Path, node: str, server: Path) -> None:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    mount = config["mounts"][0]
    async with registry_for(config_path, node, server) as registry:
        search = await call(registry, "knolo_search", {"query": "enterprise refunds", "limit": 1})
        require(len(search["hits"]) == 1 and len(search["receipts"]) == 1,
                "expected one hit and one receipt")
        hit = search["hits"][0]
        receipt_ref = search["receipts"][0]
        require("Annual enterprise refunds" in hit["excerpt"], "wrong fixture hit")
        require(hit["stateRoot"] == mount["stateRoot"] == receipt_ref["stateRoot"],
                "hit and receipt must bind to the configured state root")
        receipt_id = receipt_ref["receiptId"]
        require(receipt_id.startswith("qr_"), "missing receipt identifier")
        receipt_file = Path(config["auditDir"]) / f"{receipt_id}.json"
        receipt = json.loads(receipt_file.read_text(encoding="utf-8"))
        require(receipt["version"] == "openclaw-knolo-query-v1", "wrong receipt version")
        args = {k: hit[k] for k in ("imageId", "objectId", "stateRoot")}
        get = await call(registry, "knolo_get", args)
        require(get["content"] == hit["excerpt"], "get differs from search excerpt")
        verify = await call(registry, "knolo_verify", {"imageId": hit["imageId"]})
        require(verify["results"][0]["valid"] is True, "image did not verify")
        status = await call(registry, "knolo_status", {})
        require(status["mounts"][0]["stateRoot"] == hit["stateRoot"], "status pin differs")
        await expect_error(registry, "knolo_get", {**args, "stateRoot": "sha256-" + "0" * 64},
                           "STATE_ROOT_MISMATCH")

    # Broken audit storage must not silently return a successful search.
    # Keep the fixture and user's config untouched; only use a temporary copy.
    with tempfile.TemporaryDirectory(prefix="knolo-nanobot-") as temp:
        root = Path(temp)
        blocker = root / "not-a-directory"
        blocker.write_text("blocked", encoding="utf-8")
        bundle = root / "receipt.json"
        cli = Path(__file__).resolve().parents[2] / "packages/cli/bin/knolo.mjs"
        subprocess.run([node, str(cli), "receipt", "export", receipt_id, "--config",
                        str(config_path), "--out", str(bundle)], check=True, capture_output=True, text=True)
        replay = subprocess.run([node, str(cli), "receipt", "verify", str(bundle),
                                 "--pack", mount["path"]], check=True, capture_output=True, text=True)
        verified_receipt = json.loads(replay.stdout)
        require(verified_receipt["ok"] is True and verified_receipt["receiptId"] == receipt_id
                and verified_receipt["stateRoot"] == hit["stateRoot"]
                and verified_receipt["integrity"] == "record-and-replay"
                and verified_receipt["decision"] == "allow"
                and verified_receipt["principal"] == mount["principal"],
                "receipt replay did not prove the query and authorization")
        broken = root / "knolo-mcp.json"
        broken.write_text(json.dumps({**config, "auditDir": str(blocker / "audit")}), encoding="utf-8")
        async with registry_for(broken, node, server) as registry:
            await expect_error(registry, "knolo_search", {"query": "enterprise refunds", "limit": 1},
                               "AUDIT_UNAVAILABLE")
    print(json.dumps({"tools": sorted(PREFIX + t for t in TOOLS), "receiptId": receipt_id,
                      "stateRoot": hit["stateRoot"], "excerpt": hit["excerpt"],
                      "negativeCases": ["STATE_ROOT_MISMATCH", "AUDIT_UNAVAILABLE"],
                      "receiptIntegrity": verified_receipt["integrity"], "modelCalled": False}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path, help="Generated fixture knolo-mcp.json")
    parser.add_argument("--node", default=shutil.which("node") or "node")
    parser.add_argument("--server", type=Path, default=Path(__file__).resolve().parents[2] / "packages/mcp/bin/knolo-mcp.mjs")
    options = parser.parse_args()
    asyncio.run(main(options.config.resolve(strict=True), options.node, options.server.resolve(strict=True)))
