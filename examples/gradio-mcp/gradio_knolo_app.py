"""Gradio web UI querying a pinned local Knolo Knowledge Image via @knolo/mcp@0.2.6 stdio."""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

RECEIPT_RE = re.compile(r"qr_[a-f0-9]{24}")


def search_knolo_image(query: str, image_id: str = "glama-demo", limit: int = 3) -> tuple[str, str]:
    """Run knolo_search over stdio and return (result_text, receipt_id)."""
    config_path = os.environ.get("KNOLO_MCP_CONFIG", "")
    if not config_path or not Path(config_path).is_absolute():
        raise ValueError("Set KNOLO_MCP_CONFIG to an absolute path so @knolo/mcp fails closed")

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
                    "clientInfo": {"name": "gradio-knolo-ui", "version": "0.1.0"},
                },
            },
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {
                    "name": "knolo_search",
                    "arguments": {"imageId": image_id, "query": query, "limit": int(limit)},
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
                return text, (match.group(0) if match else "")
        raise RuntimeError("No response from @knolo/mcp")
    finally:
        proc.stdin.close()
        proc.terminate()
        proc.wait(timeout=5)


def build_demo():
    """Construct a local Gradio interface displaying pinned search hits and receipt IDs."""
    import gradio as gr

    return gr.Interface(
        fn=search_knolo_image,
        inputs=[
            gr.Textbox(label="Query", value="policy"),
            gr.Textbox(label="Image ID", value="glama-demo"),
            gr.Slider(minimum=1, maximum=10, step=1, value=3, label="Limit"),
        ],
        outputs=[
            gr.Textbox(label="Knolo Search Evidence", lines=12),
            gr.Textbox(label="Audit Receipt ID (qr_...)"),
        ],
        title="Knolo Pinned Knowledge Image Explorer (Gradio + MCP)",
    )


if __name__ == "__main__":
    build_demo().launch()
