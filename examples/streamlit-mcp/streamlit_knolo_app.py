"""Streamlit local explorer for querying pinned Knolo Knowledge Images over @knolo/mcp@0.2.6 stdio."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


def run_knolo_query(knolo_config_path: str, image_id: str, query: str, limit: int = 3) -> dict[str, Any]:
    """Query a pinned Knowledge Image over @knolo/mcp@0.2.6 stdio and return hits + receipt ID."""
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
        for req in (
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "streamlit-knolo", "version": "0.1.0"},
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
                return {"imageId": image_id, "receiptId": match.group(0) if match else None, "text": text}
        raise RuntimeError("No response from @knolo/mcp")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


def render_app() -> None:
    """Render the Streamlit interface."""
    import streamlit as st

    st.title("Knolo Pinned Knowledge Image Inspector")
    cfg = st.text_input("KNOLO_MCP_CONFIG (absolute path)", value=os.environ.get("KNOLO_MCP_CONFIG", "/absolute/knolo-mcp.json"))
    image_id = st.text_input("Image ID", value="glama-demo")
    query = st.text_input("Search query", value="policy")
    if st.button("Search pinned image"):
        result = run_knolo_query(cfg, image_id, query)
        st.code(result["receiptId"] or "(no receipt)", language="text")
        st.text_area("Evidence", value=result["text"], height=260)


if __name__ == "__main__":
    render_app()
