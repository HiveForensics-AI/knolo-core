"""Stdio MCP server settings and Google GenAI tool config for Knolo.

The host owns the model. Importing this module does not start the server and
does not call Gemini.
"""

from __future__ import annotations

import json
import os
from collections.abc import Sequence
from pathlib import Path

from google.genai import types
from mcp import ClientSession, StdioServerParameters
from mcp import types as mcp_types

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.5"

SYSTEM_INSTRUCTION = (
    "Answer from knolo_search and knolo_get only. Include each receipt id in "
    "the reply. A receipt means the image pin and policy check ran. It does "
    "not mean a claim is proven. Do not invent passages."
)


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_args() -> list[str]:
    raw = os.environ.get("KNOLO_MCP_ARGS")
    if raw is None:
        return ["-y", PUBLISHED_PACKAGE]
    parsed = json.loads(raw)
    if not isinstance(parsed, list) or not all(
        isinstance(item, str) for item in parsed
    ):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def server_params(config: Path | None = None) -> StdioServerParameters:
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    return StdioServerParameters(
        command=command,
        args=[*server_args(), "--config", str(resolved)],
    )


def build_generate_config(
    session: ClientSession,
) -> types.GenerateContentConfig:
    """Build a GenerateContentConfig wired directly to a live MCP session."""
    return types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        tools=[session],
    )


def mcp_tools_to_gemini_tool(
    tools: Sequence[mcp_types.Tool],
) -> types.Tool:
    """Convert listed MCP tools into public Google GenAI FunctionDeclarations."""
    declarations = [
        types.FunctionDeclaration(
            name=tool.name,
            description=tool.description,
            parameters_json_schema=getattr(
                tool, "input_schema", getattr(tool, "inputSchema", {})
            ),
        )
        for tool in tools
    ]
    return types.Tool(function_declarations=declarations)
