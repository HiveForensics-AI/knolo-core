"""AutoGen reader for a pinned Knolo image. Importing starts no processes."""

from __future__ import annotations

import json
import os
from pathlib import Path

from autogen_agentchat.agents import AssistantAgent
from autogen_core.models import ChatCompletionClient
from autogen_ext.tools.mcp import McpWorkbench, StdioServerParams

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.5"
READER_TOOLS = {"knolo_search", "knolo_get", "knolo_verify", "knolo_status"}


def server_params(config: Path | None = None) -> StdioServerParams:
    """Resolve a trusted local configuration and preserve argument boundaries."""
    if config is None:
        raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
        if not raw:
            raise ValueError("Set KNOLO_MCP_CONFIG to an absolute config path.")
        config = Path(raw)
    if not config.is_absolute():
        raise ValueError("The Knolo config path must be absolute.")
    raw_args = os.environ.get("KNOLO_MCP_ARGS")
    args = ["-y", PUBLISHED_PACKAGE] if raw_args is None else json.loads(raw_args)
    if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return StdioServerParams(
        command=os.environ.get("KNOLO_MCP_COMMAND", "npx"),
        args=[*args, "--config", str(config)],
        read_timeout_seconds=60,
    )


async def build_agent(client: ChatCompletionClient, workbench: McpWorkbench) -> AssistantAgent:
    """Build a reader with a started workbench and a host-provided model client."""
    names = {tool["name"] for tool in await workbench.list_tools()}
    if names != READER_TOOLS:
        raise ValueError("Expected only the four read-only Knolo reader tools.")
    return AssistantAgent(
        "knolo_reader",
        model_client=client,
        workbench=workbench,
        system_message=(
            "Answer only from Knolo search results. Cite object and receipt IDs. "
            "A receipt checks integrity and policy, not the truth of a claim. "
            "Say when the image has no supporting passage."
        ),
        max_tool_iterations=3,
    )
