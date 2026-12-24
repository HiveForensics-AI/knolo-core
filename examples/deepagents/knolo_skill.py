"""Load one specifically approved, short Knolo skill into a fresh Deep Agents run."""

from __future__ import annotations

import json
from dataclasses import dataclass

from deepagents import FilesystemPermission, create_deep_agent
from deepagents.backends import StateBackend
from deepagents.backends.utils import create_file_data
from mcp import ClientSession

PATH = "/skills/settling/SKILL.md"
QUERY = "instrument settling"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


@dataclass(frozen=True)
class Pin:
    sha256: str
    root: str


@dataclass(frozen=True)
class Skill:
    text: str
    pin: Pin
    receipt_id: str
    object_id: str
    result_root: str

    def invoke(self, model, question):
        # Do not carry the first edition's files or skill index into a later run.
        graph = create_deep_agent(
            model=model,
            backend=StateBackend(),
            skills=["/skills/"],
            permissions=[
                FilesystemPermission(operations=["write"], paths=["/skills/**"], mode="deny")
            ],
        )
        return graph.invoke(
            {
                "files": {PATH: create_file_data(self.text)},
                "messages": [("user", question)],
            },
            config={"recursion_limit": 12},
        )


async def call(session: ClientSession, name: str, **params) -> dict:
    reply = await session.call_tool(name, params)
    require(not reply.isError, f"Knolo rejected {name}")
    data = reply.structuredContent
    if data is None:
        data = json.loads(reply.content[0].text)
    require(isinstance(data, dict), f"unexpected {name} reply")
    return data


def decode(hit: dict, item: dict, expected: Pin, trusted_body: str) -> Skill:
    # Paths and the complete instruction text are chosen by the host.
    for result in (hit, item):
        require(
            result["imageId"] == "skills" and result["stateRoot"] == expected.root,
            "unexpected mount or edition",
        )
        require(
            result["objectId"] == hit["objectId"] and result["kind"] == "chunk", "object mismatch"
        )
    require(hit["match"] == "all", "partial search result")
    header, _, body = item["content"].partition("\n\n")
    require(header.splitlines()[:1] == ["source: " + PATH.lstrip("/")], "unexpected source")
    require(item["start"] == 0 and body == trusted_body.rstrip("\n"), "not the approved full text")
    return Skill(body, expected, hit["receiptId"], hit["objectId"], hit["resultRoot"])


async def resolve(session: ClientSession, pin: Pin, approved_body: str) -> Skill:
    checked = (await call(session, "knolo_verify", imageId="skills"))["results"]
    require(len(checked) == 1 and checked[0]["valid"] is True, "verification failed")
    require(
        (checked[0]["byteSha256"], checked[0]["stateRoot"]) == (pin.sha256, pin.root),
        "wrong pinned edition",
    )
    matches = await call(session, "knolo_search", query=QUERY, imageIds=["skills"], limit=2)
    require(len(matches["hits"]) == 1, "expected one unambiguous match")
    hit = matches["hits"][0]
    item = await call(
        session, "knolo_get", imageId="skills", objectId=hit["objectId"], stateRoot=pin.root
    )
    return decode(hit, item, pin, approved_body)
