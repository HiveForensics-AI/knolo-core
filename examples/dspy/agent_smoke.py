"""Run the ReAct loop with a scripted local LM and the real Knolo tools."""
import asyncio
import json

import dspy
from dspy.utils import DummyLM

from agent import ask
from bridge import run_with_tools


async def check(tools):
    model = DummyLM([
        {"next_thought": "Search the policy", "next_tool_name": "knolo_search",
         "next_tool_args": {"query": "enterprise refunds", "limit": 4}},
        {"next_thought": "Verify the returned image", "next_tool_name": "knolo_verify",
         "next_tool_args": {"imageId": "support-policy"}},
        {"next_thought": "Done", "next_tool_name": "finish", "next_tool_args": {}},
        {"reasoning": "The retrieved policy specifies 30 days.",
         "answer": "Annual enterprise refunds are available within 30 days. [support-policy]"},
    ])
    with dspy.context(lm=model):
        result = await ask(tools)
    assert result.trajectory["tool_name_0"] == "knolo_search"
    assert "Annual enterprise refunds" in result.trajectory["observation_0"]
    assert result.trajectory["tool_name_1"] == "knolo_verify"
    hit = json.loads(result.trajectory["observation_0"])["hits"][0]
    verified = json.loads(result.trajectory["observation_1"])["results"][0]
    assert verified["valid"] is True and verified["stateRoot"] == hit["stateRoot"]
    assert "30 days" in result.answer and hit["imageId"] in result.answer
    return "ReAct searched and verified the real MCP image using a scripted local model."


if __name__ == "__main__":
    print(asyncio.run(run_with_tools(check)))
