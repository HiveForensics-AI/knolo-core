#!/usr/bin/env python3
"""Minimal stdio MCP bridge for connecting Parlant guidelines to @knolo/mcp.

Knolo does not call an LLM and does not read API keys. Pins, authorization
policy, and auditDir remain locked inside the local knolo-mcp.json file.
Parlant owns the LLM session and enforces behavioral guidelines that require
the agent to call `knolo_search` and `knolo_get` before answering policy
questions.

Offline self-check (no Parlant or network install required):
  python3 examples/parlant/tool_bridge.py \
    --config /absolute/knolo-mcp.json \
    --command node \
    --args '["packages/mcp/bin/knolo-mcp.mjs"]' \
    --query "enterprise refunds"
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from typing import Any


class KnoloStdioMcpClient:
    """Line-delimited JSON-RPC 2.0 client over stdio for @knolo/mcp."""

    def __init__(
        self,
        config_path: str,
        command: str = "npx",
        args: list[str] | None = None,
    ) -> None:
        if not os.path.isabs(config_path):
            raise ValueError("Knolo MCP config path must be absolute.")
        base_args = (
            list(args)
            if args is not None
            else ["-y", "@knolo/mcp@0.2.6"]
        )
        self._cmd = [command, *base_args, "--config", config_path]
        self._proc: subprocess.Popen[str] | None = None
        self._next_id = 1

    def __enter__(self) -> "KnoloStdioMcpClient":
        self._proc = subprocess.Popen(
            self._cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        self.request(
            "initialize",
            {
                "protocolVersion": "2025-11-25",
                "capabilities": {},
                "clientInfo": {"name": "parlant-knolo-bridge", "version": "0.1.0"},
            },
        )
        self.notify("notifications/initialized", {})
        return self

    def __exit__(self, *_exc: object) -> None:
        if self._proc is None:
            return
        try:
            if self._proc.stdin:
                self._proc.stdin.close()
        finally:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self._proc.kill()
            self._proc = None

    def notify(self, method: str, params: dict[str, Any]) -> None:
        assert self._proc is not None and self._proc.stdin is not None
        self._proc.stdin.write(
            json.dumps({"jsonrpc": "2.0", "method": method, "params": params}) + "\n"
        )
        self._proc.stdin.flush()

    def request(self, method: str, params: dict[str, Any] | None = None) -> Any:
        assert self._proc is not None
        assert self._proc.stdin is not None and self._proc.stdout is not None
        req_id = self._next_id
        self._next_id += 1
        payload: dict[str, Any] = {"jsonrpc": "2.0", "id": req_id, "method": method}
        if params is not None:
            payload["params"] = params
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

        for line in self._proc.stdout:
            trimmed = line.strip()
            if not trimmed.startswith("{"):
                continue
            msg = json.loads(trimmed)
            if msg.get("id") != req_id:
                continue
            if "error" in msg:
                raise RuntimeError(f"MCP error on {method}: {msg['error']}")
            return msg.get("result")

        stderr_text = self._proc.stderr.read() if self._proc.stderr else ""
        raise RuntimeError(f"MCP server closed before responding to {method}: {stderr_text}")

    def list_tools(self) -> list[str]:
        result = self.request("tools/list")
        return sorted(tool["name"] for tool in result.get("tools", []))

    def call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        result = self.request("tools/call", {"name": name, "arguments": arguments})
        if result.get("isError"):
            raise RuntimeError(f"Tool {name} failed: {result}")
        if isinstance(result.get("structuredContent"), dict):
            return result["structuredContent"]
        for part in result.get("content", []):
            if part.get("type") == "text":
                return json.loads(part["text"])
        raise RuntimeError(f"Unexpected tool payload from {name}: {result}")


def register_parlant_knolo_tools(config_path: str) -> dict[str, Any]:
    """Optional Parlant SDK helper (requires `pip install parlant`).

    Returns Parlant `@p.tool` callables backed by the pinned local @knolo/mcp
    server so guidelines can mandate grounded retrieval and receipt capture.
    """
    import parlant.sdk as p  # type: ignore[import-not-found]

    @p.tool
    async def search_pinned_knowledge(
        context: p.ToolContext, query: str, limit: int = 3
    ) -> p.ToolResult:
        del context
        with KnoloStdioMcpClient(config_path) as client:
            result = client.call_tool("knolo_search", {"query": query, "limit": limit})
        return p.ToolResult(data=result)

    @p.tool
    async def get_verified_evidence(
        context: p.ToolContext, image_id: str, object_id: str, state_root: str
    ) -> p.ToolResult:
        del context
        with KnoloStdioMcpClient(config_path) as client:
            result = client.call_tool(
                "knolo_get",
                {
                    "imageId": image_id,
                    "objectId": object_id,
                    "stateRoot": state_root,
                },
            )
        return p.ToolResult(data=result)

    return {
        "tools": [search_pinned_knowledge, get_verified_evidence],
        "guideline": {
            "condition": "the user asks a question governed by pinned policy or operational docs",
            "action": (
                "call search_pinned_knowledge first, fetch the exact passage with "
                "get_verified_evidence, and include the returned receiptId and stateRoot "
                "without claiming external proof beyond local digest integrity"
            ),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Parlant <-> @knolo/mcp stdio bridge")
    parser.add_argument("--config", required=True, help="Absolute path to knolo-mcp.json")
    parser.add_argument("--command", default="npx", help="Server executable (default: npx)")
    parser.add_argument(
        "--args",
        default='["-y", "@knolo/mcp@0.2.6"]',
        help="JSON array of arguments preceding --config",
    )
    parser.add_argument("--query", default="enterprise refunds", help="Search query to run")
    parser.add_argument("--limit", type=int, default=3, help="Max search hits")
    ns = parser.parse_args()

    parsed_args = json.loads(ns.args)
    if not isinstance(parsed_args, list) or not all(isinstance(a, str) for a in parsed_args):
        raise ValueError("--args must be a JSON array of strings.")

    with KnoloStdioMcpClient(ns.config, command=ns.command, args=parsed_args) as client:
        tools = client.list_tools()
        status = client.call_tool("knolo_status", {})
        search = client.call_tool("knolo_search", {"query": ns.query, "limit": ns.limit})
        hits = search.get("hits", [])
        receipts = search.get("receipts", [])
        receipt_id = (
            receipts[0].get("receiptId")
            if receipts
            else (hits[0].get("receiptId") if hits else None)
        )
        fetched = None
        if hits:
            first = hits[0]
            fetched = client.call_tool(
                "knolo_get",
                {
                    "imageId": first["imageId"],
                    "objectId": first["objectId"],
                    "stateRoot": first["stateRoot"],
                },
            )

    print(
        json.dumps(
            {
                "ok": True,
                "tools": tools,
                "mountCount": len(status.get("mounts", [])),
                "hitCount": len(hits),
                "receiptId": receipt_id,
                "fetchedObjectId": fetched.get("objectId") if isinstance(fetched, dict) else None,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
