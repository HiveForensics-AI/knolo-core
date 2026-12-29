"""Qwen-Agent assistant that mounts the Knolo MCP server.

Qwen-Agent starts each configured MCP server as a subprocess when the agent
is built, so the Knolo stdio server plugs in through the same ``mcpServers``
block every other host uses. This module builds the assistant; it does not
call a model on import. Set DASHSCOPE_API_KEY (or pass a key) to run it.

    python examples/qwen_agent/assistant.py "What is the refund window?"

Qwen-Agent owns the model. Knolo stays a read-only tool server.
"""

from __future__ import annotations

import sys

from qwen_agent.agents import Assistant

import server


def mcp_function_list(config_path) -> list[dict]:
    """Return the ``function_list`` entry that starts the Knolo server.

    ``server.published_mcp_config`` is the ``mcpServers`` block; Qwen-Agent
    accepts it directly and launches the command with its own arguments.
    """
    block = server.published_mcp_config()
    block["mcpServers"]["knolo"]["args"] = server.command_args(config_path)[1]
    block["mcpServers"]["knolo"]["command"] = server.command_args(config_path)[0]
    return [block]


def build_assistant(config_path, api_key: str | None = None) -> Assistant:
    llm_cfg: dict = {"model": "qwen3-max", "model_type": "qwen_dashscope"}
    if api_key:
        llm_cfg["api_key"] = api_key
    return Assistant(
        llm=llm_cfg,
        system_message=(
            "You answer from a pinned Knolo knowledge image through the knolo "
            "MCP tools. A receipt proves integrity, not that a claim is true."
        ),
        function_list=mcp_function_list(config_path),
    )


def main(argv: list[str]) -> int:
    config_path = server.mcp_config_path()
    if config_path is None:
        print("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
        return 2
    question = " ".join(argv) or "What is the refund window?"
    assistant = build_assistant(config_path)
    messages = []
    for messages in assistant.run([{"role": "user", "content": question}]):
        pass
    for message in reversed(messages):
        if message.get("role") == "assistant" and message.get("content"):
            print(message["content"])
            return 0
    print("The model returned no answer.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
