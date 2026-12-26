"""Marvin AI Python task tool backed by a pinned local Knolo Knowledge Image over stdio."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


def search_pinned_knolo(query: str, image_id: str = "glama-demo", limit: int = 3) -> dict[str, Any]:
    """Tool callable by a Marvin Agent or Task to query a pinned Knolo Knowledge Image."""
    config_path = os.environ.get("KNOLO_MCP_CONFIG", "")
    if not config_path or not Path(config_path).is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path so @knolo/mcp fails closed")

    proc = subprocess.Popen(
        ["npx", "-y", "@knolo/mcp@0.2.6", "--config", config_path],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    assert proc.stdin and proc.stdout
    try:
        for req in (
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "marvin-knolo-tool", "version": "0.1.0"},
                },
            },
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {
                    "name": "knolo_search",
                    "arguments": {"imageId": image_id, "query": query, "limit": limit},
                },
            },
        ):
            proc.stdin.write(json.dumps(req) + "\n")
        proc.stdin.flush()

        for line in proc.stdout:
            trimmed = line.strip()
            if not trimmed.startswith("{"):
                continue
            msg = json.loads(trimmed)
            if msg.get("id") == 2:
                if "error" in msg:
                    raise RuntimeError(f"knolo_search error: {msg['error']}")
                blocks = msg.get("result", {}).get("content", [])
                text = "\n".join(b.get("text", "") for b in blocks if isinstance(b, dict))
                match = RECEIPT_RE.search(text)
                return {
                    "imageId": image_id,
                    "receiptId": match.group(0) if match else None,
                    "evidence": text,
                }
        raise RuntimeError("No response from @knolo/mcp")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


def run_marvin_review(question: str) -> Any:
    """Attach search_pinned_knolo to a Marvin Agent."""
    import marvin

    agent = marvin.Agent(
        name="KnoloReviewer",
        instructions="Use search_pinned_knolo and report the exact qr_ receiptId.",
        tools=[search_pinned_knolo],
    )
    return marvin.run(question, agents=[agent])
