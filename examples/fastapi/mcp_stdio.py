"""Zero-dependency Python stdio JSON-RPC 2.0 client for @knolo/mcp@0.2.6.

This module spawns the pinned Knolo MCP server over stdio, performs the MCP
handshake, and exposes typed helpers for knolo_status, knolo_search, knolo_get,
and knolo_verify. Importing this module does not spawn a subprocess or call any
model.
"""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
PROTOCOL_VERSION = "2024-11-05"


class KnoloMcpError(RuntimeError):
    """Raised when the Knolo MCP server fails closed or returns a tool error."""

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.code = code


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    if "\x00" in raw:
        raise ValueError("KNOLO_MCP_CONFIG must not contain NUL bytes.")
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_command() -> str:
    raw = os.environ.get("KNOLO_MCP_COMMAND", "npx").strip()
    if not raw or "\x00" in raw:
        raise ValueError("KNOLO_MCP_COMMAND must be a non-empty command.")
    return raw


def server_args() -> list[str]:
    raw = os.environ.get("KNOLO_MCP_ARGS")
    if raw is None:
        return ["-y", PUBLISHED_PACKAGE]
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("KNOLO_MCP_ARGS must be valid JSON.") from exc
    if not isinstance(parsed, list) or not all(
        isinstance(item, str) and "\x00" not in item for item in parsed
    ):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def _extract_error_code(text: str) -> str | None:
    for candidate in (
        "AUDIT_UNAVAILABLE",
        "IMAGE_UNAVAILABLE",
        "IMAGE_INVALID",
        "PIN_MISMATCH",
        "POLICY_DENIED",
    ):
        if candidate in text:
            return candidate
    return None


def _parse_tool_body(result: dict[str, Any]) -> dict[str, Any]:
    if result.get("isError") or result.get("is_error"):
        text = json.dumps(result, default=str)
        raise KnoloMcpError(text, code=_extract_error_code(text))
    structured = result.get("structuredContent")
    if isinstance(structured, dict):
        return structured
    content = result.get("content")
    if isinstance(content, list) and content and isinstance(content[0], dict):
        text = content[0].get("text")
        if isinstance(text, str):
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
    raise KnoloMcpError("Knolo MCP tool returned no structured body.")


class KnoloStdioClient:
    """Synchronous context manager talking MCP over stdio to @knolo/mcp."""

    def __init__(
        self,
        config_path: Path | None = None,
        *,
        command: str | None = None,
        args: list[str] | None = None,
    ) -> None:
        resolved = mcp_config_path() if config_path is None else config_path
        if resolved is None:
            raise ValueError(
                "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
            )
        if not resolved.is_absolute():
            raise ValueError("Knolo MCP config path must be absolute.")
        self.config_path = resolved
        self.command = server_command() if command is None else command
        self.args = server_args() if args is None else list(args)
        self._proc: subprocess.Popen[str] | None = None
        self._next_id = 1

    def __enter__(self) -> KnoloStdioClient:
        cmd = [self.command, *self.args, "--config", str(self.config_path)]
        self._proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        self._request(
            "initialize",
            {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {},
                "clientInfo": {"name": "knolo-fastapi-example", "version": "1.0.0"},
            },
        )
        self._notify("notifications/initialized", {})
        return self

    def __exit__(self, *_exc: object) -> None:
        if self._proc is None:
            return
        proc = self._proc
        self._proc = None
        try:
            if proc.stdin and not proc.stdin.closed:
                proc.stdin.close()
        except OSError:
            pass
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)

    def _send(self, payload: dict[str, Any]) -> None:
        if self._proc is None or self._proc.stdin is None:
            raise KnoloMcpError("Knolo MCP stdio client is not open.")
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

    def _notify(self, method: str, params: dict[str, Any]) -> None:
        self._send({"jsonrpc": "2.0", "method": method, "params": params})

    def _request(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        if self._proc is None or self._proc.stdout is None:
            raise KnoloMcpError("Knolo MCP stdio client is not open.")
        req_id = self._next_id
        self._next_id += 1
        self._send(
            {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params}
        )
        while True:
            line = self._proc.stdout.readline()
            if not line:
                stderr = ""
                if self._proc.stderr is not None:
                    stderr = self._proc.stderr.read().strip()
                raise KnoloMcpError(
                    stderr or "Knolo MCP server closed stdout before replying.",
                    code=_extract_error_code(stderr),
                )
            line = line.strip()
            if not line:
                continue
            message = json.loads(line)
            if message.get("id") != req_id:
                continue
            if "error" in message:
                err_text = json.dumps(message["error"], default=str)
                raise KnoloMcpError(err_text, code=_extract_error_code(err_text))
            result = message.get("result")
            if not isinstance(result, dict):
                raise KnoloMcpError("Knolo MCP response result must be an object.")
            return result

    def list_tools(self) -> list[str]:
        result = self._request("tools/list", {})
        tools = result.get("tools", [])
        return sorted(
            str(tool["name"])
            for tool in tools
            if isinstance(tool, dict) and isinstance(tool.get("name"), str)
        )

    def call_tool(
        self, name: str, arguments: dict[str, Any]
    ) -> dict[str, Any]:
        result = self._request(
            "tools/call", {"name": name, "arguments": arguments}
        )
        return _parse_tool_body(result)

    def status(self) -> dict[str, Any]:
        return self.call_tool("knolo_status", {})

    def search(
        self,
        query: str,
        *,
        limit: int = 5,
        mount: str | None = None,
    ) -> dict[str, Any]:
        args: dict[str, Any] = {"query": query, "limit": limit}
        if mount is not None:
            args["mount"] = mount
        return self.call_tool("knolo_search", args)

    def get(self, object_id: str, *, mount: str | None = None) -> dict[str, Any]:
        args: dict[str, Any] = {"objectId": object_id}
        if mount is not None:
            args["mount"] = mount
        return self.call_tool("knolo_get", args)

    def verify(self, image_id: str | None = None) -> dict[str, Any]:
        args: dict[str, Any] = {}
        if image_id is not None:
            args["imageId"] = image_id
        return self.call_tool("knolo_verify", args)
