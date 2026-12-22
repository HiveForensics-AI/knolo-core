"""Run the ReAct loop with a scripted local LM and the real Knolo tools."""
import asyncio

import dspy
from dspy.utils import DummyLM

from agent import ask
from bridge import run_with_tools


async def check(tools):
    model = DummyLM([
        {"next_thought": "Search the policy", "next_tool_name": "knolo_search",
         "next_tool_args": {"query": "enterprise refunds", "limit": 4}},
        {"next_thought": "Done", "next_tool_name": "finish", "next_tool_args": {}},
        {"reasoning": "The retrieved policy specifies 30 days.",
         "answer": "Annual enterprise refunds are available within 30 days."},
    ])
    with dspy.context(lm=model):
        result = await ask(tools)
    assert result.trajectory["tool_name_0"] == "knolo_search"
    assert "Annual enterprise refunds" in result.trajectory["observation_0"]
    assert "30 days" in result.answer
    return "ReAct searched the real MCP server using a scripted local model."


if __name__ == "__main__":
    print(asyncio.run(run_with_tools(check)))
