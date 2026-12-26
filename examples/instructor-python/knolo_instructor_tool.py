"""Instructor (Python) structured-output adapter backed by a pinned Knolo Knowledge Image.

Runs read-only `@knolo/mcp@0.2.6` lookups over stdio to gather pinned excerpts
and `qr_` audit receipt IDs, then passes only the grounded excerpts into an
Instructor Pydantic response model so structured answers carry exact image
provenance.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


class GroundedAnswer(BaseModel):
    """Typed Instructor response bound to a Knolo receipt."""

    summary: str = Field(..., description="Concise answer grounded only in the mounted image")
    receipt_id: str = Field(..., pattern=r"^qr_[a-f0-9]{24}$")
    image_id: str = Field(..., min_length=1)


def fetch_knolo_evidence(
    knolo_config_path: str, image_id: str, query: str, limit: int = 3
) -> dict[str, Any]:
    """Invoke @knolo/mcp@0.2.6 over stdio and return evidence text plus receipt ID."""
    cfg = Path(knolo_config_path)
    if not cfg.is_absolute():
        raise ValueError("knolo_config_path must be absolute so @knolo/mcp fails closed")

    proc = subprocess.Popen(
        ["npx", "-y", "@knolo/mcp@0.2.6", "--config", str(cfg)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    assert proc.stdin and proc.stdout
    try:
        requests = [
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "instructor-knolo", "version": "0.1.0"},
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
        ]
        for payload in requests:
            proc.stdin.write(json.dumps(payload) + "\n")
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
                if not match:
                    raise RuntimeError("knolo_search response omitted a qr_ receipt id")
                return {
                    "imageId": image_id,
                    "receiptId": match.group(0),
                    "evidenceText": text,
                }
        raise RuntimeError("MCP server closed before returning knolo_search result")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


if __name__ == "__main__":
    evidence = fetch_knolo_evidence(
        os.environ["KNOLO_MCP_CONFIG"],
        os.environ.get("KNOLO_IMAGE_ID", "glama-demo"),
        os.environ.get("KNOLO_QUERY", "policy"),
    )
    print(json.dumps(evidence, indent=2))
