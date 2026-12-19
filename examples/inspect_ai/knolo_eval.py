"""Score a retrieval policy with Inspect AI and a pinned local Knolo image."""

import asyncio
import json
import subprocess
from pathlib import Path

from inspect_ai import Task, task
from inspect_ai.dataset import Sample
from inspect_ai.model import (
    ChatMessageAssistant,
    ChatMessageTool,
    ModelOutput,
    execute_tools,
)
from inspect_ai.scorer import (
    CORRECT,
    INCORRECT,
    Score,
    Scorer,
    Target,
    accuracy,
    scorer,
)
from inspect_ai.solver import Generate, Solver, TaskState, solver
from inspect_ai.tool import (
    ToolCall,
    ToolSource,
    mcp_connection,
    mcp_server_stdio,
    mcp_tools,
)

HERE = Path(__file__).resolve().parent
SERVER = HERE.parents[1] / "packages" / "mcp" / "bin" / "knolo-mcp.mjs"
ABSTAIN = "ABSTAIN"


def search_tools(config: str) -> ToolSource:
    """Expose just the read-only search operation to this evaluation."""
    if not Path(config).is_absolute():
        raise ValueError("Expected an absolute Knolo config path")
    server = mcp_server_stdio(
        name="knolo", command="node", args=[str(SERVER), "--config", config]
    )
    return mcp_tools(server, tools=["knolo_search"])


def replay(config: str, query: str, result: dict) -> dict:
    """Verify the recorded hit or miss before granting any credit."""
    checked = subprocess.run(
        ["node", str(HERE / "replay.mjs"), config],
        input=json.dumps({"query": query, "result": result}),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if checked.returncode:
        raise ValueError("Knolo evidence did not replay for this sample")
    return json.loads(checked.stdout)


@solver
def retrieve(config: str, *, require_all: bool = True) -> Solver:
    async def solve(state: TaskState, generate: Generate) -> TaskState:
        tools = search_tools(config)
        call = ToolCall(
            id="search-" + str(state.sample_id),
            function="knolo_search",
            arguments={
                "query": state.input_text,
                "imageIds": ["support-policy"],
                "limit": 1,
            },
        )
        # Record an ordinary Inspect tool turn, with no generation or sampling.
        state.messages.append(ChatMessageAssistant(content="", tool_calls=[call]))
        async with mcp_connection(tools):
            turn = await execute_tools(state.messages, tools)
        state.messages.extend(turn.messages)
        message = state.messages[-1]
        if not isinstance(message, ChatMessageTool) or message.tool_call_id != call.id:
            raise ValueError("Missing search result")
        if message.error:
            raise RuntimeError(message.error.message)
        hits = json.loads(message.text)["hits"]
        response = ABSTAIN
        if hits and (not require_all or hits[0]["match"] == "all"):
            response = hits[0]["excerpt"]
        state.output = ModelOutput.from_content(model="retrieval", content=response)
        return state

    return solve


@scorer(metrics=[accuracy()])
def evidence(config: str) -> Scorer:
    async def score(state: TaskState, target: Target) -> Score:
        message = state.messages[-1]
        if (
            not isinstance(message, ChatMessageTool)
            or message.function != "knolo_search"
        ):
            raise ValueError("Expected a knolo_search observation")
        proof = await asyncio.to_thread(
            replay, config, state.input_text, json.loads(message.text)
        )
        # Replay checks retrieval integrity. The dataset determines whether
        # an excerpt answers this particular question.
        answer = state.output.completion
        return Score(
            value=CORRECT if answer == target.text else INCORRECT,
            answer=answer,
            explanation="Search match = " + proof["match"],
            metadata=proof,
        )

    return score


@task
def support_policy(config: str, require_all: bool = True) -> Task:
    return Task(
        dataset=[
            Sample(
                id="annual",
                input="enterprise refunds",
                target="Annual enterprise refunds are available within 30 days.",
            ),
            Sample(
                id="monthly",
                input="monthly plans",
                target="Monthly plans are available within 14 days.",
            ),
            Sample(id="partial", input="enterprise shipping", target=ABSTAIN),
            Sample(id="miss", input="weekend shipping", target=ABSTAIN),
        ],
        solver=retrieve(config, require_all=require_all),
        scorer=evidence(config),
    )
