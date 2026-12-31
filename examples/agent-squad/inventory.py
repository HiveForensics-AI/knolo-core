"""Agent Squad handoff for two independent, pinned Knolo collections."""

import json
from collections import defaultdict

from agent_squad.agents import (
    Agent,
    AgentOptions,
    CapturedToolResult,
    GroundedAgent,
    GroundedAgentOptions,
    ToolOutputCurator,
)
from agent_squad.tools import MCPToolProvider
from agent_squad.types import AgentProviderType, ConversationMessage, ParticipantRole

SOURCES = ("checklist", "count")
LIMIT = 12  # One more than the entire fixture. A full page may hide a duplicate.
REFERENCE = ("imageId", "objectId", "stateRoot")
RECEIPT = ("imageId", "stateRoot", "receiptId", "planRoot", "resultRoot")


def message(content):
    return ConversationMessage(role=ParticipantRole.ASSISTANT.value, content=content)


class Reader(Agent):
    """Issue explicit tool calls through Agent Squad's normal callback path."""

    def __init__(self, tools: MCPToolProvider):
        super().__init__(AgentOptions(name="Reader", description="Look up a kit"))
        self.tools = tools
        self.sequence = 0

    async def call(self, name, **arguments):
        # This selects a local message format. There is no Bedrock client.
        self.sequence += 1
        request = message(
            [
                {
                    "toolUse": {
                        "name": name,
                        "input": arguments,
                        "toolUseId": f"step-{self.sequence}",
                    }
                }
            ]
        )
        result = await self.tools.tool_handler(
            AgentProviderType.BEDROCK.value, request, []
        )
        return result.content[0]["toolResult"]["content"][0]["text"]

    async def process_request(
        self, input_text, user_id, session_id, chat_history, additional_params=None
    ):
        await self.call("knolo_verify")
        text = await self.call(
            "knolo_search", query=input_text, imageIds=list(SOURCES), limit=LIMIT
        )
        try:
            hits = json.loads(text)["hits"]
        except (TypeError, KeyError, ValueError):
            # The provider can also return a plain-text tool error.
            hits = []
        if len(hits) < LIMIT:
            for hit in hits:
                await self.call("knolo_get", **{key: hit[key] for key in REFERENCE})
        # GroundedAgent must discard this draft, even for a zero-hit search.
        return message([{"text": "Unreviewed draft"}])


def only(items):
    (item,) = items
    return item


def identity(row, fields):
    key = tuple(row[name] for name in fields)
    if not all(isinstance(value, str) and value for value in key):
        raise ValueError("missing reference")
    return key


class Inventory(ToolOutputCurator):
    """Only matching full reads and their own query receipts reach the presenter."""

    def __init__(self, kit: str):
        self.kit = kit

    def curate(self, results: list[CapturedToolResult]) -> str:
        by_tool = defaultdict(list)
        for record in results:
            by_tool[record.name].append(
                getattr(record.result, "structured_content", None)
            )
        try:
            report = self.compare(
                only(by_tool["knolo_verify"])["results"],
                only(by_tool["knolo_search"]),
                by_tool["knolo_get"],
            )
        except (KeyError, TypeError, ValueError):
            report = {"status": "unknown", "reason": "incomplete or ambiguous evidence"}
        return json.dumps({"kit": self.kit, **report}, sort_keys=True)

    def compare(self, verified, search, reads):
        if len(search["hits"]) >= LIMIT:
            return {"status": "unknown", "reason": "result limit reached"}
        # The gatherer acts on the text channel. The curator receives
        # structured content. Every hit must consume exactly one full read.
        pending = {identity(read, REFERENCE): read for read in reads}
        if len(pending) != len(reads) or len(pending) != len(search["hits"]):
            raise ValueError("inconsistent reads")
        rows, sources = {}, {}
        for hit in search["hits"]:
            name = hit["imageId"]
            mount = only(m for m in verified if m["imageId"] == name)
            if mount["valid"] is not True or mount["stateRoot"] != hit["stateRoot"]:
                raise ValueError("unverified image")
            key = identity(hit, RECEIPT)
            receipt = only(r for r in search["receipts"] if identity(r, RECEIPT) == key)
            read = pending.pop(identity(hit, REFERENCE))
            if read["start"] != 0 or read["kind"] != "chunk":
                raise ValueError("expected a chunk from the beginning")
            row = json.loads(read["content"])
            if row["kit"] != self.kit:
                continue  # a neighbouring kit can mention this one in a note
            if name in rows:
                return {"status": "unknown", "reason": "multiple records"}
            if name not in SOURCES:
                raise ValueError("unexpected source")
            pieces = row["pieces"]
            if (
                type(row["revision"]) is not int
                or row["revision"] < 1
                or not isinstance(pieces, dict)
                or not pieces
            ):
                raise ValueError("missing revision or counts")
            if not all(type(n) is int and n >= 0 for n in pieces.values()):
                raise ValueError("invalid count")
            rows[name] = row
            sources[name] = {k: read[k] for k in REFERENCE}
            sources[name]["receiptId"] = receipt["receiptId"]

        if set(rows) != set(SOURCES):
            return {"status": "unknown", "reason": "missing source"}
        expected, observed = (rows[name] for name in SOURCES)
        if expected["revision"] != observed["revision"]:
            return {"status": "unknown", "reason": "different revisions"}
        wanted, found = expected["pieces"], observed["pieces"]
        if wanted.keys() != found.keys():
            return {"status": "unknown", "reason": "unreported part"}
        delta = {
            part: found[part] - n for part, n in wanted.items() if found[part] != n
        }
        return {
            "status": "mismatch" if delta else "match",
            "revision": expected["revision"],
            "delta": delta,
            "sources": sources,
        }


async def compare_kit(kit: str, tools: MCPToolProvider, presenter: Agent):
    """Run serially per provider. Keep the presenter's chat history empty."""
    agent = GroundedAgent(
        GroundedAgentOptions(
            name="Kit desk",
            description="Compare a returned kit with its checklist",
            tools=tools,
            gatherer=Reader(tools),
            presenter=presenter,
            curator=Inventory(kit),
            save_chat=False,
        )
    )
    return await agent.process_request(kit, "demo", "inventory", [])
