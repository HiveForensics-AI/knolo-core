"""AutoGen reader for pinned Knolo images over a host-owned stdio workbench."""

from __future__ import annotations

import json
import os
from pathlib import Path

from autogen_agentchat.agents import AssistantAgent
from autogen_core.models import ChatCompletionClient
from autogen_ext.tools.mcp import McpWorkbench, StdioServerParams

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
READER_TOOLS = {"knolo_search", "knolo_get", "knolo_verify", "knolo_status"}


def config_path() -> Path:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        raise ValueError("Set KNOLO_MCP_CONFIG to an absolute config path.")
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("The Knolo config path must be absolute.")
    return path


def server_params(config: Path | None = None) -> StdioServerParams:
    """Build an argument vector without a shell; importing starts no process."""
    path = config_path() if config is None else config
    if not path.is_absolute():
        raise ValueError("The Knolo config path must be absolute.")
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    if not command.strip():
        raise ValueError("KNOLO_MCP_COMMAND must not be empty.")
    raw = os.environ.get("KNOLO_MCP_ARGS")
    args = ["-y", PUBLISHED_PACKAGE] if raw is None else json.loads(raw)
    if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return StdioServerParams(
        command=command,
        args=[*args, "--config", str(path)],
        read_timeout_seconds=60,
    )


async def build_agent(
    client: ChatCompletionClient, workbench: McpWorkbench
) -> AssistantAgent:
    """Attach a started workbench. The caller owns both it and the model client."""
    names = {tool["name"] for tool in await workbench.list_tools()}
    if names != READER_TOOLS:
        raise ValueError("Expected only the four read-only Knolo reader tools.")
    return AssistantAgent(
        "knolo_reader",
        model_client=client,
        workbench=workbench,
        system_message=(
            "Answer from Knolo search and get results. Cite imageId, objectId, "
            "stateRoot and receiptId. Say when no supporting passage is available. "
            "Verification checks integrity and policy, not the truth of a claim."
        ),
        max_tool_iterations=4,
    )
