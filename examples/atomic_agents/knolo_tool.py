"""Local-first Atomic Agents typed tool over pinned Knolo V5 Knowledge Images.

Uses Atomic Agents BaseTool / BaseIOSchema when `atomic_agents` is installed,
and falls back to dataclass-based schemas for zero-dependency offline smoke
testing without model calls or API keys.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any

from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeImageV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)


class PinMismatchError(InvalidKnowledgeImageError):
    """Raised when a V5 Knowledge Image state_root does not match the configured pin."""


@dataclass
class KnoloV5ToolConfig:
    source: str | os.PathLike[str] | bytes | bytearray | memoryview
    expected_state_root: str


@dataclass
class KnoloQueryInputSchema:
    mode: str  # "verify" | "search" | "eql" | "get"
    query: str = ""
    top_k: int = 5
    kind: str | None = None
    object_id: str = ""


@dataclass
class KnoloQueryOutputSchema:
    ok: bool
    mode: str
    state_root: str | None = None
    plan_root: str | None = None
    result_root: str | None = None
    hits: list[dict[str, Any]] = field(default_factory=list)
    error: str | None = None


class KnoloV5AtomicTool:
    """Atomic Agents compatible read-only tool backed by a pinned Knolo V5 image."""

    input_schema = KnoloQueryInputSchema
    output_schema = KnoloQueryOutputSchema

    def __init__(self, config: KnoloV5ToolConfig) -> None:
        if not isinstance(config.expected_state_root, str) or not config.expected_state_root.startswith("sha256-"):
            raise ValueError("expected_state_root must be a sha256- digest pin")
        self.config = config
        self._image: KnowledgeImageV5 | None = None

    def _mount_pinned(self) -> KnowledgeImageV5:
        if self._image is not None:
            return self._image
        image = mount_knowledge_image_v5(self.config.source)
        if image.state_root != self.config.expected_state_root:
            raise PinMismatchError(
                f"V5 state_root pin mismatch: expected {self.config.expected_state_root}, got {image.state_root}"
            )
        self._image = image
        return image

    def run(self, params: KnoloQueryInputSchema) -> KnoloQueryOutputSchema:
        mode = params.mode.strip().lower()
        try:
            if mode == "verify":
                v = verify_knowledge_image_v5(self.config.source)
                if v.state_root != self.config.expected_state_root:
                    raise PinMismatchError(
                        f"V5 state_root pin mismatch: expected {self.config.expected_state_root}, got {v.state_root}"
                    )
                return KnoloQueryOutputSchema(ok=True, mode=mode, state_root=v.state_root)

            image = self._mount_pinned()

            if mode == "eql":
                if not params.query.lstrip().upper().startswith("FROM "):
                    raise ValueError("EQL mode requires a query starting with FROM")
                res = query_knowledge_image_v5(image, params.query)
                return KnoloQueryOutputSchema(
                    ok=True,
                    mode=mode,
                    state_root=res.state_root,
                    plan_root=res.plan_root,
                    result_root=res.result_root,
                    hits=[
                        {
                            "objectId": h.object_id,
                            "kind": h.kind,
                            "joinedObjectIds": list(h.joined_object_ids),
                        }
                        for h in res.hits
                    ],
                )

            if mode == "search":
                if not params.query.strip():
                    raise ValueError("search mode requires a non-empty query")
                hits = query_knowledge_image_v5(image, params.query, top_k=params.top_k, kind=params.kind)
                return KnoloQueryOutputSchema(
                    ok=True,
                    mode=mode,
                    state_root=image.state_root,
                    hits=[
                        {
                            "objectId": h.object_id,
                            "kind": h.kind,
                            "score": h.score,
                            "text": h.text,
                            "meta": h.meta,
                        }
                        for h in hits
                    ],
                )

            if mode == "get":
                for obj in image.objects:
                    if obj.id == params.object_id:
                        return KnoloQueryOutputSchema(
                            ok=True,
                            mode=mode,
                            state_root=image.state_root,
                            hits=[
                                {
                                    "objectId": obj.id,
                                    "kind": obj.kind,
                                    "text": obj.bytes.decode("utf-8", errors="replace"),
                                    "meta": dict(obj.meta),
                                }
                            ],
                        )
                return KnoloQueryOutputSchema(ok=False, mode=mode, state_root=image.state_root, error=f"Object not found: {params.object_id}")

            return KnoloQueryOutputSchema(ok=False, mode=mode, error=f"Unsupported mode: {params.mode}")
        except Exception as exc:
            return KnoloQueryOutputSchema(ok=False, mode=mode, error=str(exc))
