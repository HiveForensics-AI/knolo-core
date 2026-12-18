"""Hand off a public policy search without sharing the support session."""

import argparse
import hashlib
import json
import shutil
import subprocess
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from strands.tools.mcp import MCPClient

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "examples/glama"
SERVER = ROOT / "packages/mcp/bin/knolo-mcp.mjs"
CLI = ROOT / "packages/cli/bin/knolo.mjs"
QUERY = "enterprise refunds"
# Synthetic caller details. Neither belongs in the query.
CALLER = {"agentId": "private-returns-desk", "sessionId": "case-472@example.invalid"}


def receipt(cwd: Path, *args: str | Path) -> dict:
    output = subprocess.check_output(
        ["node", CLI, "receipt", *args], cwd=cwd, timeout=30
    )
    return json.loads(output)


def configure(work: Path) -> Path:
    pins = json.loads((DEMO / "pins.json").read_bytes())
    config = work / "knolo-mcp.json"
    mount = {
        "id": "handbook",
        "path": str(DEMO / "demo.v5"),
        "policyPath": str(DEMO / "policy.json"),
        "sha256": pins["sha256"],
        "stateRoot": pins["stateRoot"],
        "principal": "mcp:reader",
        "agents": [CALLER["agentId"]],
    }
    config.write_text(
        json.dumps({**CALLER, "auditDir": str(work / "audit"), "mounts": [mount]}),
        encoding="utf-8",
    )
    return config


def local_client(config: Path) -> MCPClient:
    servers = json.loads(Path(__file__).with_name("mcp.json").read_bytes())
    server = servers["mcpServers"]["knolo"]
    mcp = json.loads((ROOT / "packages/mcp/package.json").read_bytes())
    # Keep the Strands tool filter and prefix. Avoid npx and the user's environment.
    if server["command"] != "npx" or server["args"] != [
        "-y",
        f"@knolo/mcp@{mcp['version']}",
        "--config",
        "${KNOLO_MCP_CONFIG}",
    ]:
        raise ValueError("Unexpected Strands launcher")
    server["command"] = "node"
    server["args"] = [str(SERVER), "--config", str(config)]
    (client,) = MCPClient.load_servers(servers)
    return client


def search(config: Path, query: str) -> dict:
    with local_client(config) as client:
        names = sorted(tool.tool_name for tool in client.list_tools_sync())
        if names != ["policy_knolo_get", "policy_knolo_search"]:
            raise RuntimeError(f"Unexpected Strands tools: {names}")

        def call(name: str, args: dict) -> dict:
            result = client.call_tool_sync(
                tool_use_id=name,
                name=name,
                arguments=args,
                read_timeout_seconds=timedelta(seconds=30),
            )
            if result["status"] != "success" or result.get("isError"):
                raise RuntimeError(f"{name} failed")
            return result["structuredContent"]

        result = call(
            "knolo_search", {"imageIds": ["handbook"], "query": query, "limit": 1}
        )
        if not result["hits"]:
            raise RuntimeError("No policy hit to share")
        hit = result["hits"][0]
        if hit["receiptId"] != result["receipts"][0]["receiptId"]:
            raise RuntimeError("Search receipt mismatch")
        page = call(
            "knolo_get", {key: hit[key] for key in ("imageId", "objectId", "stateRoot")}
        )
        if (
            "Annual enterprise refunds are available within 30 days."
            not in page["content"]
        ):
            raise RuntimeError("Unexpected policy passage")
        return hit


def check_shareable(bundle: dict) -> None:
    record = bundle["receipt"]
    text = json.dumps(bundle)
    if (
        bundle.get("redacted") != {"caller": True}
        or "caller" in record
        or "recordDigest" in record
        or any(value in text for value in CALLER.values())
    ):
        raise ValueError("Caller details were not redacted")
    # Redaction deliberately retains the question. Approve only the public demo query.
    terms = record["queryResult"]["plan"]["textQuery"]["terms"]
    if record["query"] != QUERY or [term["text"] for term in terms] != QUERY.split():
        raise ValueError("Do not share a private question")


def handoff(destination: Path) -> str:
    with TemporaryDirectory(prefix="knolo-private-") as directory:
        work = Path(directory)
        config = configure(work)
        hit = search(config, QUERY)
        export = ("export", hit["receiptId"], "--config", config)
        original = receipt(work, *export)["receipt"]
        if original["caller"] != CALLER or not original["recordDigest"]:
            raise RuntimeError("Missing private audit data")
        redacted = work / "query.receipt.json"
        receipt(work, *export, "--redact", "--out", redacted)
        bundle = json.loads(redacted.read_bytes())
        check_shareable(bundle)
        if hit["objectId"] not in {
            item["objectId"] for item in bundle["receipt"]["returned"]
        }:
            raise RuntimeError("Receipt does not contain the selected object")
        # Only two files leave the sender. Never copy the config or audit directory.
        shutil.copyfile(redacted, destination / redacted.name)
        shutil.copyfile(DEMO / "demo.v5", destination / "demo.v5")
        return hit["receiptId"]


def verify(directory: Path, receipt_id: str) -> dict:
    pair = ("query.receipt.json", "--pack", "demo.v5")
    check = receipt(directory, "verify", *pair)
    received = (directory / pair[0]).read_bytes()
    check_shareable(json.loads(received))
    if (
        not check["ok"]
        or not check["redactedCaller"]
        or check["receiptId"] != receipt_id
        or check["decision"] != "allow"
        or check["integrity"] != "record-and-replay"
    ):
        raise RuntimeError("Unexpected replay result")
    cite = receipt(directory, "cite", *pair)
    digest = hashlib.sha256(received).hexdigest()
    if cite != {
        "version": "knolo-verified-answer-v1",
        "bundleSha256": f"sha256-{digest}",
        "pack": {"byteSha256": check["byteSha256"], "stateRoot": check["stateRoot"]},
    }:
        raise RuntimeError("Citation does not match the received bytes")
    return {"query": QUERY, "check": check, "cite": cite}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, help="Keep the two public files in a new directory"
    )
    args = parser.parse_args()
    with TemporaryDirectory(prefix="knolo-reader-") as directory:
        reader = Path(directory)
        receipt_id = handoff(reader)
        # The private config, original audit record and server are gone.
        report = verify(reader, receipt_id)
        if args.out:
            args.out.mkdir()
            for name in ("query.receipt.json", "demo.v5"):
                shutil.copyfile(reader / name, args.out / name)
        print(json.dumps(report, indent=2))
