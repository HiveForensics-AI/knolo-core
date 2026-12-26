"""Stdio MCP client settings for Swarms agents.

The host owns the model. Importing this module does not connect, does not start
the MCP server, and does not call a model.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from swarms.schemas.mcp_schemas import MCPConnection
from swarms.tools.mcp_manager import MCPManager

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_command() -> tuple[str, list[str]]:
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    raw_args = os.environ.get("KNOLO_MCP_ARGS")
    if raw_args is None:
        args = ["-y", PUBLISHED_PACKAGE]
    else:
        parsed = json.loads(raw_args)
        if not isinstance(parsed, list) or not all(
            isinstance(item, str) for item in parsed
        ):
            raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
        args = list(parsed)
    return command, args


def knolo_connection(config: Path | None = None) -> MCPConnection:
    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    command, args = server_command()
    return MCPConnection(
        name="knolo",
        transport="stdio",
        command=command,
        args=[*args, "--config", str(resolved)],
    )


def knolo_manager(config: Path | None = None) -> MCPManager:
    return MCPManager(
        mcp_config=knolo_connection(config),
        agent_name="knolo_reader",
    )


def knolo_agent(
    config: Path | None = None,
    *,
    model_name: str | None = None,
    llm: object | None = None,
):
    from swarms import Agent

    return Agent(
        agent_name="knolo_reader",
        agent_description=(
            "Searches a pinned Knolo Knowledge Image and reports receipt ids."
        ),
        system_prompt=(
            "Answer from knolo_search only. Include each receipt id and "
            "object id in the reply. A receipt means the image pin and "
            "policy check ran. It does not mean a claim is proven. Do not "
            "invent passages."
        ),
        mcp_config=knolo_connection(config),
        model_name=model_name,
        llm=llm,
        max_loops=1,
    )
