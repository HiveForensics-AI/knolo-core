"""Run voice turns through a Pipecat pipeline and the Knolo server. No model call."""

from __future__ import annotations

import asyncio
import json
import subprocess
import sys
from collections.abc import Callable
from dataclasses import dataclass, fields
from pathlib import Path
from typing import Any

from loguru import logger
from pipecat.frames.frames import (
    Frame,
    FunctionCallFromLLM,
    FunctionCallResultFrame,
    InterruptionFrame,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMMessagesAppendFrame,
    LLMTextFrame,
    OutputTransportMessageUrgentFrame,
    TTSAudioRawFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
)
from pipecat.processors.frame_processor import FrameDirection
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame
from pipecat.services.llm_service import LLMService
from pipecat.services.mcp_service import MCPClient
from pipecat.services.settings import LLMSettings, TTSSettings
from pipecat.services.tts_service import TTSService
from pipecat.tests.utils import SleepFrame, WaitUntilFrame, run_test

import knolo_voice

EXPECTED_TOOLS = ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"]
EXCERPT = "Annual enterprise refunds are available within 30 days."
NO_SOURCE = "I have no source for that."
SAMPLE_RATE = 16000


def check(condition: object, message: str) -> None:
    if not condition:
        raise SystemExit(message)


def no_settings(kind: type) -> dict[str, Any]:
    """Pipecat logs an error for a setting that is left out."""
    return {item.name: None for item in fields(kind) if item.name != "extra"}


class ScriptedLLM(LLMService):
    """Stands in for the model: search for the question, then say what came back."""

    def __init__(self) -> None:
        values = no_settings(LLMSettings)
        values["extensions"] = [knolo_voice.KnoloEvidence()]
        super().__init__(settings=LLMSettings(**values))
        self.answer = ""

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)
        if not isinstance(frame, LLMContextFrame):
            await self.push_frame(frame, direction)
            return
        last = frame.context.get_messages()[-1]
        await self.push_frame(LLMFullResponseStartFrame())
        if last["role"] == "user":
            query = {"query": last["content"]}
            call = FunctionCallFromLLM("knolo_search", "call-1", query, frame.context)
            await self.run_function_calls([call])
        else:
            excerpts = json.loads(last["content"]).get("excerpts", [])
            self.answer = " ".join(item["text"] for item in excerpts) or NO_SOURCE
            await self.push_frame(LLMTextFrame(self.answer))
        await self.push_frame(LLMFullResponseEndFrame())


class SilentTTS(TTSService):
    """Stands in for the voice: one silent audio frame for each sentence."""

    def __init__(self) -> None:
        super().__init__(
            push_start_frame=True,
            push_stop_frames=True,
            sample_rate=SAMPLE_RATE,
            settings=TTSSettings(**no_settings(TTSSettings)),
        )

    async def run_tts(self, text: str, context_id: str):
        yield TTSAudioRawFrame(bytes(640), SAMPLE_RATE, 1, context_id=context_id)


@dataclass
class Turn:
    read: dict
    spoken: str
    evidence: list[dict]


async def ask(
    config: Path, question: str, after_start: Callable[[], None] | None = None
) -> Turn:
    """Ask one question. Returns what the model read and what the client received."""
    llm = ScriptedLLM()
    async with knolo_voice.knolo_client(config) as knolo:
        tools = await knolo.tools()
        offered = [(tool.name, list(tool.properties)) for tool in tools.standard_tools]
        check(offered == [("knolo_search", ["query"])], f"offered {offered}")
        if after_start:
            after_start()
        context = LLMContext(tools=tools)
        user, assistant = LLMContextAggregatorPair(context)
        message = {"role": "user", "content": question}

        def answered() -> bool:
            messages = context.get_messages()
            return bool(llm.answer) and messages[-1].get("content") == llm.answer

        down, _ = await run_test(
            Pipeline([user, llm, SilentTTS(), assistant]),
            enable_rtvi=True,
            start_timeout=30,
            frames_to_send=[
                LLMMessagesAppendFrame([message], run_llm=True),
                WaitUntilFrame(answered, timeout=30),
            ],
        )
    wire = [
        frame.message
        for frame in down
        if isinstance(frame, OutputTransportMessageUrgentFrame)
        and frame.message["type"] in ("server-message", "bot-llm-text")
    ]
    evidence = [item["data"] for item in wire if item["type"] == "server-message"]
    audio = [i for i, frame in enumerate(down) if isinstance(frame, TTSAudioRawFrame)]
    check(audio, "the answer was not spoken")
    if evidence:
        order = [item["type"] for item in wire]
        check(order == ["server-message", "bot-llm-text"], f"client order {order}")
        sent = [isinstance(frame, RTVIServerMessageFrame) for frame in down].index(True)
        check(sent < audio[0], "evidence came after the audio")
    read = next(m for m in context.get_messages() if m["role"] == "tool")["content"]
    check("sha256-" not in read and "qr_" not in read, f"the model read an id: {read}")
    return Turn(json.loads(read), llm.answer, evidence)


def changed_config(config: Path, name: str, change: Callable[[dict], None]) -> Path:
    body = json.loads(config.read_text(encoding="utf-8"))
    change(body)
    copy = config.with_name(name)
    copy.write_text(json.dumps(body), encoding="utf-8")
    return copy


def wrong_pin(body: dict) -> None:
    body["mounts"][0]["stateRoot"] = "sha256-" + "0" * 64


async def assert_tools(config: Path) -> list[str]:
    async with MCPClient(knolo_voice.server_parameters(config)) as knolo:
        names = sorted(tool.name for tool in (await knolo.tools()).standard_tools)
    check(names == EXPECTED_TOOLS, f"tools {names}")
    return names


async def assert_hit(config: Path) -> dict:
    turn = await ask(config, "enterprise refunds")
    excerpts = [{"text": EXCERPT, "match": "all"}]
    check(turn.read == {"evidence": "found", "excerpts": excerpts}, f"read {turn.read}")
    check(turn.spoken == EXCERPT, f"spoken {turn.spoken!r}")
    check(len(turn.evidence) == 1, f"evidence {turn.evidence}")
    message = turn.evidence[0]
    check(message["type"] == knolo_voice.MESSAGE_TYPE, f"message {message}")
    check(len(message["citations"]) == 1, f"citations {message}")
    citation = message["citations"][0]
    body = json.loads(config.read_text(encoding="utf-8"))
    path = Path(body["auditDir"]) / f"{citation['receiptId']}.json"
    receipt = json.loads(path.read_text(encoding="utf-8"))
    check(receipt["version"] == "openclaw-knolo-query-v1", f"receipt {receipt}")
    hit = receipt["queryResult"]["hits"][0]
    expected = {
        "imageId": body["mounts"][0]["id"],
        "objectId": hit["objectId"],
        "stateRoot": body["mounts"][0]["stateRoot"],
        "receiptId": receipt["receiptId"],
    }
    check(citation == expected, f"citation {citation} is not receipt {expected}")
    return citation


async def assert_no_evidence(config: Path) -> dict[str, str]:
    audit = config.with_name("not-a-directory")
    audit.write_text("blocked", encoding="utf-8")
    blocked = changed_config(
        config, "blocked.json", lambda body: body.update(auditDir=str(audit / "audit"))
    )
    repinned = changed_config(config, "repinned.json", lambda body: None)
    turns = {
        "nothing matches": (await ask(config, "zeppelin moorage"), "NO_MATCH"),
        "audit not writable": (
            await ask(blocked, "enterprise refunds"),
            "AUDIT_UNAVAILABLE",
        ),
        "pin changed in session": (
            await ask(
                repinned,
                "enterprise refunds",
                lambda: changed_config(repinned, repinned.name, wrong_pin),
            ),
            "IMAGE_INVALID",
        ),
    }
    for name, (turn, reason) in turns.items():
        expected = {"evidence": "none", "reason": reason}
        check(turn.read == expected, f"{name}: the model read {turn.read}")
        check(turn.spoken == NO_SOURCE, f"{name}: spoken {turn.spoken!r}")
        check(turn.evidence == [], f"{name}: the client received {turn.evidence}")
    return {name: reason for name, (_, reason) in turns.items()}


async def assert_wrong_pin_does_not_start(config: Path) -> None:
    wrong = changed_config(config, "wrong-pin.json", wrong_pin)
    try:
        async with knolo_voice.knolo_client(wrong):
            pass
    except Exception as error:
        check("Connection closed" in str(error), f"wrong pin {error!r}")
    else:
        raise SystemExit("the agent started on a wrong pin")


async def assert_frame_order() -> None:
    """The rules that a single scripted turn does not reach."""

    def found(name: str) -> FunctionCallResultFrame:
        result = knolo_voice.SearchResult({}, [{"objectId": name}])
        return FunctionCallResultFrame("knolo_search", name, {}, result)

    async def client_sees(*frames: Frame) -> list:
        down, _ = await run_test(
            ScriptedLLM(), frames_to_send=frames, start_timeout=30
        )
        return [
            frame.text
            if isinstance(frame, LLMTextFrame)
            else [item["objectId"] for item in frame.data["citations"]]
            for frame in down
            if isinstance(frame, (LLMTextFrame, RTVIServerMessageFrame))
        ]

    seen = await client_sees(
        LLMTextFrame("One moment."),
        found("a"),
        found("b"),
        LLMTextFrame("Thirty"),
        LLMTextFrame(" days."),
    )
    check(seen == ["One moment.", ["a", "b"], "Thirty", " days."], f"order {seen}")
    pause = SleepFrame()
    seen = await client_sees(
        found("a"), pause, InterruptionFrame(), pause, LLMTextFrame("Hello.")
    )
    check(seen == ["Hello."], f"after an interruption {seen}")


async def run(config: Path) -> dict:
    tools = await assert_tools(config)
    citation = await assert_hit(config)
    no_evidence = await assert_no_evidence(config)
    await assert_wrong_pin_does_not_start(config)
    await assert_frame_order()
    return {
        "tools": tools,
        "spoken": EXCERPT,
        "evidence": citation,
        "noEvidence": no_evidence,
        "modelCalled": False,
    }


def main() -> None:
    config = knolo_voice.mcp_config_path()
    check(config, "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    if sys.argv[1:] == ["--inner"]:
        logger.remove()
        logger.add(sys.stderr, level="WARNING")
        print(json.dumps(asyncio.run(run(config))))
        return
    # Every knolo-mcp child inherits this stderr pipe. The pipe only closes when
    # the smoke and all of its children have exited.
    inner = subprocess.Popen(
        [sys.executable, __file__, "--inner"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        encoding="utf-8",
        errors="replace",
    )
    try:
        out, log = inner.communicate(timeout=180)
    except subprocess.TimeoutExpired:
        inner.kill()
        raise SystemExit("the smoke or an MCP server did not exit") from None
    check(inner.returncode == 0, log)
    check("does not match its state-root pin" in log, log)
    print(json.dumps({**json.loads(out), "exited": True}))


if __name__ == "__main__":
    main()
