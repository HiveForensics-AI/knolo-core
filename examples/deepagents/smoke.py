"""Run A, B and A again with real MCP and Deep Agents, without a model API."""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
from statistics import mean
from tempfile import TemporaryDirectory

from deepagents.backends.utils import file_data_to_string
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage
from langsmith import tracing_context
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from fixture import Tools, reviewed, run_env
from knolo_skill import PATH, QUERY, Pin, Skill, require, resolve

PINS = {
    "A": Pin(
        "b6d79e76cf58452c6c0844d21092df743b62bc38bf824b0a947d50be59642c15",
        "sha256-388b20865bea8a05d1496c60b42e7223e220098740f28f2e252117330f6d9377",
    ),
    "B": Pin(
        "a3aff86addde5e719945b43497e3baddf612ca15ed541b86ce74709be2b87ead",
        "sha256-dbd2868ad796b24cf149b57afab689bc967fa975d598e0ae03d704444a06b362",
    ),
}


class Scripted(FakeMessagesListChatModel):
    """Choose the same tools in each run. The middleware still executes the calls."""

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, *args, **kwargs):
        if self.i == 0:
            prompt = str(messages[0].content)
            require(PATH in prompt and QUERY in prompt, "missing skill metadata")
            require("Discard the first" not in prompt, "body appeared before read_file")
        return super()._generate(messages, *args, **kwargs)


def action(name: str, **params) -> AIMessage:
    return AIMessage(content="", tool_calls=[dict(id=name, name=name, args=params)])


def exercise(skill: Skill) -> float:
    model = Scripted(
        responses=[
            action("read_file", file_path=PATH),
            action("edit_file", file_path=PATH, old_string="Discard", new_string="Keep"),
            AIMessage(content="Read complete."),
        ]
    )
    with tracing_context(enabled=False):
        state = skill.invoke(model, "Which settling rule applies to these readings?")
    read, edit = [m for m in state["messages"] if m.type == "tool"]
    require(
        read.name == "read_file" and read.status == "success" and skill.text in read.content,
        "the host did not read the selected rule",
    )
    require(
        edit.name == "edit_file" and edit.status == "error" and "denied" in edit.content,
        "expected a denied edit",
    )
    require(file_data_to_string(state["files"][PATH]) == skill.text, "virtual copy changed")
    # The host computes the answer. This does not benchmark model reasoning.
    policies = {
        "Discard the first reading for warm-up.": 1,
        "Discard the first two readings for warm-up.": 2,
    }
    (count,) = [n for line, n in policies.items() if line in read.content]
    return mean([99, 8, 10, 12][count:])


def check_receipt(tools: Tools, config: Path, skill: Skill) -> None:
    proof = tools.home / "receipt.json"
    tools.run("cli", "receipt", "export", skill.receipt_id, "--config", config, "--out", proof)
    check = json.loads(tools.run("cli", "receipt", "verify", proof, "--pack", tools.pack))
    require(
        check["ok"] and check["decision"] == "allow" and check["integrity"] == "record-and-replay",
        "receipt did not replay",
    )
    require(
        (check["receiptId"], check["byteSha256"], check["stateRoot"])
        == (skill.receipt_id, skill.pin.sha256, skill.pin.root),
        "receipt identity mismatch",
    )
    receipt = json.loads(proof.read_bytes())["receipt"]
    result = receipt["queryResult"]
    require(
        receipt["query"] == QUERY
        and result["resultRoot"] == skill.result_root
        and [hit["objectId"] for hit in result["hits"]] == [skill.object_id],
        "receipt did not cover this lookup",
    )


async def fetch(tools: Tools, config: Path, edition: str) -> Skill:
    params = StdioServerParameters(
        command=tools.node,
        args=[tools.binary("mcp"), "--config", str(config)],
        env=run_env(tools.home),
        cwd=tools.home,
    )
    async with stdio_client(params) as streams, ClientSession(*streams) as session:
        await session.initialize()
        return await resolve(session, PINS[edition], reviewed(edition))


def smoke(modules: Path) -> None:
    runs = []
    for edition in ("A", "B", "A"):
        with TemporaryDirectory(prefix="knolo skill ") as tmp:
            tools = Tools(Path(tmp).resolve(), modules.resolve())
            built = tools.build(edition)
            pin = PINS[edition]
            require(
                (built["sha256"], built["stateRoot"]) == (pin.sha256, pin.root),
                "the fixture differs from the reviewed release",
            )
            config = tools.mount(pin.sha256)
            skill = asyncio.run(asyncio.wait_for(fetch(tools, config, edition), timeout=35))
            check_receipt(tools, config, skill)
            answer = exercise(skill)
            print(f"{edition}  {pin.sha256[:12]}  replay OK  read OK  edit denied  mean {answer}")
            runs.append((skill.object_id, skill.result_root, answer))
    require(runs[0] == runs[2] and runs[0][:2] != runs[1][:2], "replay mismatch")
    require([r[2] for r in runs] == [10, 11, 10], "stale rule or calculation")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--modules", default=Path("node_modules"), type=Path)
    smoke(parser.parse_args().modules)
