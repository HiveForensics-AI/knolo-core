"""Run the actual ROSA executor with a deterministic two-turn chat fixture."""

import json
import sys
from pathlib import Path

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.utils.function_calling import convert_to_openai_tool

from replay import ReplayROSA, replay_tool


class ScriptedChat(BaseChatModel):
    @property
    def _llm_type(self):
        return "offline-replay-test"

    def bind_tools(self, tools, **kwargs):
        (lookup,) = tools
        function = convert_to_openai_tool(lookup)["function"]
        assert function["name"] == "knolo_sample_at"
        assert set(function["parameters"]["properties"]) == {"topic", "sec", "nanosec"}
        return self

    def _generate(self, messages, **kwargs):
        last = messages[-1]
        if isinstance(last, ToolMessage):
            assert last.tool_call_id == "sample"
            response = AIMessage(content=last.content)
        else:
            args = {"topic": "/evaluation/control_gap", "sec": 13, "nanosec": 349999999}
            call = {"name": "knolo_sample_at", "args": args, "id": "sample"}
            response = AIMessage(content="", tool_calls=[call])
        return ChatResult(generations=[ChatGeneration(message=response)])


def demo(directory: Path):
    pins = json.loads((directory / "pins.json").read_text())
    lookup = replay_tool(
        directory / "telemetry.v5",
        sha256=pins["sha256"],
        state_root=pins["stateRoot"],
        run="short",
        clock="sim",
        max_age_ns=150_000_000,
    )
    agent = ReplayROSA(ScriptedChat(), lookup)
    result = json.loads(agent.invoke("Control gap at sim time 13.349999999?"))
    assert result["status"] == "ok" and result["age_ns"] == 149_999_999
    assert result["value"] == 0.26567065 and result["unit"] == "m"
    assert result["stateRoot"] == pins["stateRoot"] and result["objectId"]
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    demo(Path(sys.argv[1]))
