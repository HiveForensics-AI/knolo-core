"""Read scalar observations from a pinned public image, on one ROS clock."""

import hashlib
import json
from bisect import bisect_right
from pathlib import Path

from knolo import mount_knowledge_image_v5
from langchain_core.language_models import BaseChatModel
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder
from langchain_core.tools import BaseTool, tool
from pydantic import BaseModel, ConfigDict, Field
from rosa import ROSA
from rosa.tools import ROSATools

BILLION = 1_000_000_000


class Lookup(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    topic: str = Field(pattern=r"^(/[a-zA-Z_][a-zA-Z_0-9]*)+$", max_length=256)
    sec: int = Field(ge=-(2**31), lt=2**31)
    nanosec: int = Field(ge=0, lt=BILLION)

    @property
    def ticks(self) -> int:
        return self.sec * BILLION + self.nanosec


class Sample(Lookup):
    run: str = Field(min_length=1, max_length=64)
    clock: str = Field(min_length=1, max_length=64)
    value: float
    unit: str = Field(pattern=r"^[A-Za-z0-9_./%-]{1,24}$")


def replay_tool(
    path: Path,
    *,
    sha256: str,
    state_root: str,
    run: str,
    clock: str,
    max_age_ns: int,
) -> BaseTool:
    """Pin once. The model only selects a recorded topic and a ROS timestamp."""
    if type(max_age_ns) is not int or max_age_ns < 0:
        raise ValueError("Expected a nonnegative integer freshness window")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise ValueError("Image SHA-256 mismatch")
    image = mount_knowledge_image_v5(data)
    if image.state_root != state_root:
        raise ValueError("Image state root mismatch")

    streams: dict[str, dict[int, tuple[Sample, str]]] = {}
    for obj in image.objects:
        if obj.kind != "chunk" or obj.meta.get("namespace") != "rosa.scalar.v1":
            continue
        row = Sample.model_validate_json(obj.bytes)
        if (row.run, row.clock) != (run, clock):
            continue
        series = streams.setdefault(row.topic, {})
        if row.ticks in series:
            raise ValueError("Ambiguous sample stamp in one stream")
        series[row.ticks] = row, obj.id
    if not streams:
        raise ValueError("No samples for that run and clock")
    stamps = {topic: sorted(series) for topic, series in streams.items()}

    @tool(args_schema=Lookup)
    def knolo_sample_at(topic: str, sec: int, nanosec: int) -> str:
        """Look up the most recent recorded scalar at or before this ROS stamp."""
        when = Lookup(topic=topic, sec=sec, nanosec=nanosec).ticks
        result = {"run": run, "clock": clock, "stateRoot": state_root, "topic": topic}
        times = stamps.get(topic, [])
        i = bisect_right(times, when) - 1
        if i < 0:
            return json.dumps(dict(result, status="missing"))
        sample, object_id = streams[topic][times[i]]
        age = when - times[i]
        result.update(
            objectId=object_id, sec=sample.sec, nanosec=sample.nanosec, age_ns=age
        )
        if age > max_age_ns:
            return json.dumps(dict(result, status="stale"))
        return json.dumps(
            dict(result, status="ok", value=sample.value, unit=sample.unit)
        )

    knolo_sample_at.description += " Topics: " + ", ".join(sorted(streams))
    return knolo_sample_at


class _ReplayTools(ROSATools):
    """Keep ROSA's tool registration, expose only the exact replay tool."""

    def __init__(self, lookup: BaseTool):
        super().__init__(ros_version=2)
        self.add_tools([lookup])
        if not any(t is lookup for t in super().get_tools()):
            raise ValueError("ROSA did not register the replay tool")
        self.lookup = lookup

    def get_tools(self):
        return [self.lookup]


class ReplayROSA(ROSA):
    """Offline ROSA profile. The two hooks below target jpl-rosa 1.0.11."""

    def __init__(self, llm: BaseChatModel, lookup: BaseTool):
        self.lookup = lookup
        super().__init__(
            ros_version=2,
            llm=llm,
            streaming=False,
            accumulate_chat_history=False,
            max_iterations=3,
        )

    def _get_tools(self, ros_version, packages, tools, blacklist):
        return _ReplayTools(self.lookup)

    def _get_prompts(self, robot_prompts):
        return ChatPromptTemplate.from_messages(
            [
                (
                    "system",
                    (
                        "Review recorded observations only. Report a value only on ok. "
                        "Cite the run, clock, topic, sample stamp, objectId and stateRoot. "
                        "Do not infer live state or motion instructions."
                    ),
                ),
                MessagesPlaceholder("chat_history"),
                ("user", "{input}"),
                MessagesPlaceholder("agent_scratchpad"),
            ]
        )
