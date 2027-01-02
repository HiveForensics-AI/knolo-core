"""Prefect ControlFlow task wrapper querying a pinned Knolo Knowledge Image via MCP stdio."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


def knolo_pinned_search_tool(query: str, image_id: str = "glama-demo", limit: int = 3) -> dict[str, Any]:
    """ControlFlow-compatible read-only Python tool invoking @knolo/mcp@0.2.6 over stdio."""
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
        for msg in (
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "prefect-controlflow", "version": "0.1.0"},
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
            proc.stdin.write(json.dumps(msg) + "\n")
        proc.stdin.flush()

        for line in proc.stdout:
            s = line.strip()
            if not s.startswith("{"):
                continue
            resp = json.loads(s)
            if resp.get("id") == 2:
                if "error" in resp:
                    raise RuntimeError(f"knolo_search error: {resp['error']}")
                text = "\n".join(c.get("text", "") for c in resp.get("result", {}).get("content", []))
                match = RECEIPT_RE.search(text)
                return {
                    "imageId": image_id,
                    "receiptId": match.group(0) if match else None,
                    "text": text,
                }
        raise RuntimeError("No response from @knolo/mcp")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


def run_controlflow_task(question: str) -> Any:
    """Attach knolo_pinned_search_tool to a Prefect ControlFlow Agent."""
    import controlflow as cf

    agent = cf.Agent(
        name="KnoloReviewer",
        instructions="Always call knolo_pinned_search_tool and report its qr_ receiptId.",
        tools=[knolo_pinned_search_tool],
    )
    return cf.run(question, agents=[agent])
