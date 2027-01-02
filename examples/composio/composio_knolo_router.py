"""Composio Tool Router local MCP stdio bridge for a pinned Knolo Knowledge Image."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")
ALLOWED_KNOLO_TOOLS = ("knolo_get", "knolo_search", "knolo_status", "knolo_verify")


def build_composio_mcp_entry(knolo_config_path: str) -> dict[str, Any]:
    """Return a Composio custom stdio MCP server registration entry."""
    cfg = Path(knolo_config_path)
    if not cfg.is_absolute():
        raise ValueError("knolo_config_path must be absolute so @knolo/mcp fails closed")
    return {
        "name": "knolo",
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@knolo/mcp@0.2.6", "--config", str(cfg)],
        "allowed_tools": list(ALLOWED_KNOLO_TOOLS),
    }


def call_knolo_stdio_tool(
    knolo_config_path: str, tool_name: str, arguments: dict[str, Any]
) -> dict[str, Any]:
    """Execute one allowlisted Knolo tool over stdio JSON-RPC."""
    if tool_name not in ALLOWED_KNOLO_TOOLS:
        raise ValueError(f"Unsupported or disallowed Knolo tool: {tool_name}")
    entry = build_composio_mcp_entry(knolo_config_path)
    proc = subprocess.Popen(
        [entry["command"], *entry["args"]],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    assert proc.stdin and proc.stdout
    try:
        for payload in (
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "composio-knolo-router", "version": "0.1.0"},
                },
            },
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": arguments},
            },
        ):
            proc.stdin.write(json.dumps(payload) + "\n")
        proc.stdin.flush()

        for line in proc.stdout:
            trimmed = line.strip()
            if not trimmed.startswith("{"):
                continue
            msg = json.loads(trimmed)
            if msg.get("id") == 2:
                if "error" in msg:
                    raise RuntimeError(f"Knolo MCP error: {msg['error']}")
                blocks = msg.get("result", {}).get("content", [])
                text = "\n".join(b.get("text", "") for b in blocks if isinstance(b, dict))
                match = RECEIPT_RE.search(text)
                return {"tool": tool_name, "receiptId": match.group(0) if match else None, "text": text}
        raise RuntimeError("MCP server closed before responding")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


if __name__ == "__main__":
    out = call_knolo_stdio_tool(
        os.environ["KNOLO_MCP_CONFIG"],
        "knolo_search",
        {"imageId": os.environ.get("KNOLO_IMAGE_ID", "glama-demo"), "query": "policy", "limit": 3},
    )
    print(json.dumps(out, indent=2))
