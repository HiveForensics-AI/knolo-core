"""MetaGPT Action querying a pinned local Knolo Knowledge Image via @knolo/mcp@0.2.6 stdio."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


class KnoloPinnedLookupAction:
    """Read-only MetaGPT-compatible Action invoking @knolo/mcp@0.2.6 over stdio."""

    name: str = "KnoloPinnedLookup"

    def __init__(self, knolo_config_path: str) -> None:
        cfg = Path(knolo_config_path)
        if not cfg.is_absolute():
            raise ValueError("knolo_config_path must be absolute so @knolo/mcp fails closed")
        self.knolo_config_path = str(cfg)

    def run(self, image_id: str, query: str, limit: int = 3) -> dict[str, Any]:
        proc = subprocess.Popen(
            ["npx", "-y", "@knolo/mcp@0.2.6", "--config", self.knolo_config_path],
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
                        "clientInfo": {"name": "metagpt-knolo-action", "version": "0.1.0"},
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
                        "text": text,
                    }
            raise RuntimeError("No response from @knolo/mcp")
        finally:
            proc.stdin.close()
            proc.terminate()
            proc.wait(timeout=5)


if __name__ == "__main__":
    action = KnoloPinnedLookupAction(os.environ["KNOLO_MCP_CONFIG"])
    print(json.dumps(action.run(os.environ.get("KNOLO_IMAGE_ID", "glama-demo"), "policy"), indent=2))
