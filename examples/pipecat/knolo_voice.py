"""Answer a voice turn from a pinned Knolo image and send its evidence along.

A listener cannot see a citation, and hashes should not be read aloud. So one
search result is split in two: the model reads the excerpts, and the client
receives the ids as an RTVI server message just before the answer.

The host owns the model. Importing this module does not connect and does not
call a model.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from mcp import StdioServerParameters
from pipecat.frames.frames import (
    Frame,
    FunctionCallResultFrame,
    InterruptionFrame,
    LLMTextFrame,
)
from pipecat.processors.frame_processor import FrameDirection
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame
from pipecat.services.base_llm_extension import BaseLLMExtension
from pipecat.services.mcp_service import MCPClient

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
MESSAGE_TYPE = "knolo-evidence"
CITATION_FIELDS = ("imageId", "objectId", "stateRoot", "receiptId")

INSTRUCTIONS = (
    "Your replies are spoken aloud. Call knolo_search before you state a fact, "
    "with two or three key words. Use only the excerpts it returns. When a "
    "result has no excerpts, say that you have no source for that. When an "
    'excerpt says "match": "partial", say that it may not fit the question.'
)


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_parameters(config: Path) -> StdioServerParameters:
    args = json.loads(os.environ.get("KNOLO_MCP_ARGS", "null"))
    if args is None:
        args = ["-y", PUBLISHED_PACKAGE]
    if not isinstance(args, list) or not all(isinstance(item, str) for item in args):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return StdioServerParameters(
        command=os.environ.get("KNOLO_MCP_COMMAND", "npx"),
        args=[*args, "--config", str(config)],
    )


class SearchResult(dict):
    """What the model reads. Pipecat serializes the dict and not `citations`."""

    def __init__(self, body: dict[str, Any], citations: list[dict[str, str]]) -> None:
        super().__init__(body)
        self.citations = citations


def read_search(text: str) -> SearchResult:
    """Split a knolo_search reply. Anything but a complete hit is no evidence."""
    try:
        hits = json.loads(text)["hits"]
        excerpts = [{"text": hit["excerpt"], "match": hit["match"]} for hit in hits]
        citations = [{key: hit[key] for key in CITATION_FIELDS} for hit in hits]
    except (KeyError, TypeError, ValueError):
        # MCPClient does not pass on `isError`. A refusal is "CODE: message".
        code = re.match(r"([A-Z_]+): ", text)
        reason = code.group(1) if code else "SEARCH_FAILED"
        return SearchResult({"evidence": "none", "reason": reason}, [])
    if not hits:
        return SearchResult({"evidence": "none", "reason": "NO_MATCH"}, [])
    return SearchResult({"evidence": "found", "excerpts": excerpts}, citations)


def knolo_client(config: Path) -> MCPClient:
    """Offer the model one tool with one argument, `query`."""
    return MCPClient(
        server_parameters(config),
        tools_filter=["knolo_search"],
        tools_arguments={"knolo_search": {"limit": 3, "imageIds": None}},
        tools_output_filters={"knolo_search": read_search},
    )


class KnoloEvidence(BaseLLMExtension):
    """Sends the citations to the client just before the answer.

    An LLM extension sees each frame before it leaves the LLM service. A
    processor placed after the LLM is too late: Pipecat reports the answer text
    to the client when the LLM pushes it.
    """

    order = 2  # Outside Pipecat's own extensions, so held-back text stays out.

    def __init__(self) -> None:
        super().__init__()
        self._citations: list[dict[str, str]] = []

    @property
    def system_instruction(self) -> str:
        return INSTRUCTIONS

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        if isinstance(frame, InterruptionFrame):
            self._citations = []

    async def filter_push_frame(
        self, frame: Frame, direction: FrameDirection
    ) -> list[Frame]:
        if direction is FrameDirection.DOWNSTREAM:
            if isinstance(frame, FunctionCallResultFrame):
                self._citations += getattr(frame.result, "citations", [])
            elif isinstance(frame, LLMTextFrame) and self._citations:
                data = {"type": MESSAGE_TYPE, "citations": self._citations}
                self._citations = []
                return [RTVIServerMessageFrame(data=data), frame]
        return [frame]
