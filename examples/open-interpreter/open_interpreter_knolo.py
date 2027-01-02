"""Open Interpreter local helper querying a pinned Knolo Knowledge Image via @knolo/mcp@0.2.6 stdio.

Keeps documentation and runbook lookups strictly read-only and receipt-audited
without requiring arbitrary shell execution to inspect pinned Knowledge Images.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


def build_interpreter_knolo_profile(knolo_config_path: str) -> dict[str, Any]:
    """Return a read-only Open Interpreter tool descriptor targeting @knolo/mcp@0.2.6."""
    cfg = Path(knolo_config_path)
    if not cfg.is_absolute():
        raise ValueError("knolo_config_path must be absolute so @knolo/mcp fails closed")
    return {
        "name": "knolo",
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@knolo/mcp@0.2.6", "--config", str(cfg)],
        "read_only": True,
    }


def query_knolo_for_interpreter(knolo_config_path: str, image_id: str, query: str) -> dict[str, Any]:
    """Run one fail-closed knolo_search query over stdio and return hits plus qr_ receipt."""
    profile = build_interpreter_knolo_profile(knolo_config_path)
    proc = subprocess.Popen(
        [profile["command"], *profile["args"]],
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
                    "clientInfo": {"name": "open-interpreter-knolo", "version": "0.1.0"},
                },
            },
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {
                    "name": "knolo_search",
                    "arguments": {"imageId": image_id, "query": query, "limit": 3},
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
                return {"imageId": image_id, "receiptId": match.group(0) if match else None, "text": text}
        raise RuntimeError("No response from @knolo/mcp")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


if __name__ == "__main__":
    print(
        json.dumps(
            query_knolo_for_interpreter(
                os.environ["KNOLO_MCP_CONFIG"],
                os.environ.get("KNOLO_IMAGE_ID", "glama-demo"),
                os.environ.get("KNOLO_QUERY", "policy"),
            ),
            indent=2,
        )
    )
