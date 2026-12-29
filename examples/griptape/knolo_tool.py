"""Local-first Griptape tool adapter for pinned Knolo V5 Knowledge Images.

Works with Griptape's BaseTool / @activity / TextArtifact when `griptape` is
installed, and falls back to lightweight typed shims for zero-network offline
smoke testing without model calls or API keys.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeImageV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)

try:  # pragma: no cover - optional runtime dependency for live Griptape hosts
    from griptape.artifacts import ErrorArtifact, TextArtifact
    from griptape.tools import BaseTool
    from griptape.utils.decorators import activity
    from schema import Literal, Optional, Schema

    HAS_GRIPTAPE = True
except ImportError:  # Offline smoke fallback (no external package required)
    HAS_GRIPTAPE = False

    class TextArtifact:  # type: ignore[no-redef]
        def __init__(self, value: str) -> None:
            self.value = value

    class ErrorArtifact:  # type: ignore[no-redef]
        def __init__(self, value: str) -> None:
            self.value = value

    class BaseTool:  # type: ignore[no-redef]
        def __init__(self, **kwargs: Any) -> None:
            for k, v in kwargs.items():
                setattr(self, k, v)

    def activity(config: dict[str, Any]):  # type: ignore[misc]
        def decorator(fn: Any) -> Any:
            fn.activity_config = config
            return fn

        return decorator

    class Schema:  # type: ignore[no-redef]
        def __init__(self, spec: Any) -> None:
            self.spec = spec

    class Literal:  # type: ignore[no-redef]
        def __init__(self, key: str, description: str = "") -> None:
            self.key = key
            self.description = description

    class Optional(Literal):  # type: ignore[no-redef]
        pass


class PinMismatchError(InvalidKnowledgeImageError):
    """Raised when a mounted V5 Knowledge Image does not match its pinned state_root."""


class KnoloV5Tool(BaseTool):
    """Read-only Griptape tool over a pinned Knolo V5 Knowledge Image."""

    def __init__(
        self,
        source: str | os.PathLike[str] | bytes | bytearray | memoryview,
        *,
        expected_state_root: str,
        **kwargs: Any,
    ) -> None:
        super().__init__(**kwargs)
        if not isinstance(expected_state_root, str) or not expected_state_root.startswith("sha256-"):
            raise ValueError("expected_state_root must be a sha256- digest pin")
        self._source = source
        self.expected_state_root = expected_state_root
        self._image: KnowledgeImageV5 | None = None

    def _mount_pinned(self) -> KnowledgeImageV5:
        if self._image is not None:
            return self._image
        image = mount_knowledge_image_v5(self._source)
        if image.state_root != self.expected_state_root:
            raise PinMismatchError(
                f"V5 state_root pin mismatch: expected {self.expected_state_root}, got {image.state_root}"
            )
        self._image = image
        return image

    @activity(
        config={
            "description": "Verify the mounted Knolo V5 Knowledge Image and confirm its pinned state_root.",
        }
    )
    def verify_image(self, params: dict[str, Any] | None = None) -> TextArtifact | ErrorArtifact:
        del params
        try:
            verification = verify_knowledge_image_v5(self._source)
            if verification.state_root != self.expected_state_root:
                raise PinMismatchError(
                    f"V5 state_root pin mismatch: expected {self.expected_state_root}, got {verification.state_root}"
                )
            return TextArtifact(
                json.dumps(
                    {
                        "valid": verification.valid,
                        "stateRoot": verification.state_root,
                        "commitDigest": verification.commit_digest,
                        "activeSuperblock": verification.active_superblock,
                        "pinMatched": True,
                    }
                )
            )
        except Exception as exc:
            return ErrorArtifact(str(exc))

    @activity(
        config={
            "description": "Run deterministic lexical search over the pinned Knolo V5 Knowledge Image.",
            "schema": Schema(
                {
                    Literal("query", description="Search terms"): str,
                    Optional("top_k", description="Maximum hits to return (default 5)"): int,
                    Optional("kind", description="Optional object kind filter"): str,
                }
            ),
        }
    )
    def search_knowledge(self, params: dict[str, Any]) -> TextArtifact | ErrorArtifact:
        try:
            values = params.get("values", params)
            query_text = values.get("query", "")
            if not isinstance(query_text, str) or not query_text.strip():
                raise ValueError("query must be a non-empty string")
            top_k = values.get("top_k", 5)
            kind = values.get("kind")
            image = self._mount_pinned()
            hits = query_knowledge_image_v5(image, query_text, top_k=top_k, kind=kind)
            return TextArtifact(
                json.dumps(
                    {
                        "stateRoot": image.state_root,
                        "hits": [
                            {
                                "objectId": h.object_id,
                                "kind": h.kind,
                                "score": h.score,
                                "text": h.text,
                                "meta": h.meta,
                            }
                            for h in hits
                        ],
                    }
                )
            )
        except Exception as exc:
            return ErrorArtifact(str(exc))

    @activity(
        config={
            "description": "Run a bounded V5 EQL query (FROM ...) over the pinned Knolo V5 Knowledge Image.",
            "schema": Schema(
                {
                    Literal("expression", description="V5 EQL expression starting with FROM"): str,
                }
            ),
        }
    )
    def query_eql(self, params: dict[str, Any]) -> TextArtifact | ErrorArtifact:
        try:
            values = params.get("values", params)
            expr = values.get("expression", "")
            if not isinstance(expr, str) or not expr.lstrip().upper().startswith("FROM "):
                raise ValueError("expression must be a V5 EQL query starting with FROM")
            image = self._mount_pinned()
            result = query_knowledge_image_v5(image, expr)
            return TextArtifact(
                json.dumps(
                    {
                        "version": result.version,
                        "stateRoot": result.state_root,
                        "planRoot": result.plan_root,
                        "resultRoot": result.result_root,
                        "hits": [
                            {
                                "objectId": h.object_id,
                                "kind": h.kind,
                                "joinedObjectIds": list(h.joined_object_ids),
                            }
                            for h in result.hits
                        ],
                    }
                )
            )
        except Exception as exc:
            return ErrorArtifact(str(exc))

    @activity(
        config={
            "description": "Fetch one verified object by its sha256- objectId from the pinned Knolo V5 image.",
            "schema": Schema(
                {
                    Literal("object_id", description="Content-addressed sha256- object ID"): str,
                }
            ),
        }
    )
    def get_object(self, params: dict[str, Any]) -> TextArtifact | ErrorArtifact:
        try:
            values = params.get("values", params)
            object_id = values.get("object_id", "")
            image = self._mount_pinned()
            for obj in image.objects:
                if obj.id == object_id:
                    return TextArtifact(
                        json.dumps(
                            {
                                "stateRoot": image.state_root,
                                "objectId": obj.id,
                                "kind": obj.kind,
                                "text": obj.bytes.decode("utf-8", errors="replace"),
                                "meta": dict(obj.meta),
                            }
                        )
                    )
            return ErrorArtifact(f"Object not found: {object_id}")
        except Exception as exc:
            return ErrorArtifact(str(exc))
