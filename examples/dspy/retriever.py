"""Deterministic DSPy retriever backed by a pinned Knolo V5 Knowledge Image."""

from __future__ import annotations

import base64
import hashlib
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeHitV5,
    KnowledgeImageV5,
    KnowledgeQueryResultV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)

try:
    import dspy  # type: ignore[import-not-found]

    _BaseRetrieve = dspy.Retrieve
except ImportError:  # pragma: no cover - exercised in zero-dependency CI
    dspy = None

    class _BaseRetrieve:  # type: ignore[no-redef]
        def __init__(self, k: int = 3) -> None:
            self.k = k


_SHA256_RE = re.compile(r"^sha256-[0-9a-f]{64}$")


def normalize_sha256_pin(pin: str, field_name: str = "pin") -> str:
    """Validate a canonical lowercase `sha256-<64 hex>` digest pin."""
    if not isinstance(pin, str):
        raise TypeError(f"{field_name} must be a string")
    candidate = pin if pin.startswith("sha256-") else f"sha256-{pin}"
    if not _SHA256_RE.fullmatch(candidate):
        raise ValueError(f"{field_name} must be a lowercase 64-character hex digest")
    return candidate


@dataclass(frozen=True)
class KnoloPassageResult:
    """DSPy-compatible retrieval result carrying deterministic passages and pin citations."""

    passages: list[str]
    citations: list[dict[str, Any]]
    state_root: str
    commit_digest: str
    physical_digest: str

    def __iter__(self):
        return iter(self.passages)

    def __len__(self) -> int:
        return len(self.passages)


class KnoloV5Retriever(_BaseRetrieve):
    """Read-only DSPy retriever that enforces physical SHA-256 and V5 state_root pins."""

    def __init__(
        self,
        source: str | os.PathLike[str] | bytes | bytearray | memoryview,
        *,
        expected_sha256: str,
        expected_state_root: str,
        k: int = 3,
        min_score: float = 0.0,
        kind: str | None = None,
    ) -> None:
        if not isinstance(k, int) or isinstance(k, bool) or k < 1:
            raise ValueError("k must be a positive integer")
        if kind is not None and not isinstance(kind, str):
            raise TypeError("kind must be a string or None")
        super().__init__(k=k)

        pinned_sha256 = normalize_sha256_pin(expected_sha256, "expected_sha256")
        pinned_state_root = normalize_sha256_pin(expected_state_root, "expected_state_root")

        raw_bytes = (
            bytes(source)
            if isinstance(source, (bytes, bytearray, memoryview))
            else Path(os.fspath(source)).read_bytes()
        )
        actual_sha256 = "sha256-" + hashlib.sha256(raw_bytes).hexdigest()
        if actual_sha256 != pinned_sha256:
            raise InvalidKnowledgeImageError(
                f"IMAGE_INVALID: physical sha256 mismatch (expected {pinned_sha256}, got {actual_sha256})"
            )

        verification = verify_knowledge_image_v5(raw_bytes)
        if not verification.valid or verification.state_root != pinned_state_root:
            raise InvalidKnowledgeImageError(
                f"IMAGE_INVALID: state_root mismatch (expected {pinned_state_root}, got {verification.state_root})"
            )

        self._image: KnowledgeImageV5 = mount_knowledge_image_v5(raw_bytes)
        self._objects_by_id = {obj.id: obj for obj in self._image.objects}
        self._physical_digest = actual_sha256
        self._min_score = min_score
        self._kind = kind

    @classmethod
    def from_base64_fixture(
        cls,
        fixture_path: str | os.PathLike[str],
        *,
        expected_sha256: str,
        expected_state_root: str,
        k: int = 3,
        min_score: float = 0.0,
        kind: str | None = None,
    ) -> KnoloV5Retriever:
        path = Path(os.fspath(fixture_path))
        raw = base64.b64decode(path.read_text(encoding="utf-8").strip(), validate=True)
        return cls(
            raw,
            expected_sha256=expected_sha256,
            expected_state_root=expected_state_root,
            k=k,
            min_score=min_score,
            kind=kind,
        )

    @property
    def state_root(self) -> str:
        return self._image.state_root

    @property
    def commit_digest(self) -> str:
        return self._image.commit_digest

    @property
    def physical_digest(self) -> str:
        return self._physical_digest

    def forward(
        self,
        query_or_queries: str | list[str],
        k: int | None = None,
        **_: Any,
    ) -> Any:
        limit = self.k if k is None else k
        if not isinstance(limit, int) or isinstance(limit, bool) or limit < 1:
            raise ValueError("k must be a positive integer")

        queries = [query_or_queries] if isinstance(query_or_queries, str) else list(query_or_queries)
        if not all(isinstance(q, str) for q in queries):
            raise TypeError("query_or_queries must be a string or list of strings")

        passages: list[str] = []
        citations: list[dict[str, Any]] = []
        seen_ids: set[str] = set()

        for q in queries:
            raw_result = query_knowledge_image_v5(
                self._image,
                q,
                top_k=limit,
                min_score=self._min_score,
                kind=self._kind,
            )
            if isinstance(raw_result, KnowledgeQueryResultV5):
                for eql_hit in raw_result.hits[:limit]:
                    if eql_hit.object_id in seen_ids:
                        continue
                    seen_ids.add(eql_hit.object_id)
                    obj = self._objects_by_id.get(eql_hit.object_id)
                    text = obj.bytes.decode("utf-8", errors="replace") if obj else ""
                    passages.append(text)
                    citations.append(
                        {
                            "objectId": eql_hit.object_id,
                            "kind": eql_hit.kind,
                            "joinedObjectIds": list(eql_hit.joined_object_ids),
                            "stateRoot": self._image.state_root,
                            "commitDigest": self._image.commit_digest,
                            "physicalDigest": self._physical_digest,
                            "planRoot": raw_result.plan_root,
                            "resultRoot": raw_result.result_root,
                        }
                    )
            else:
                hits: list[KnowledgeHitV5] = raw_result
                for hit in hits[:limit]:
                    if hit.object_id in seen_ids:
                        continue
                    seen_ids.add(hit.object_id)
                    passages.append(hit.text)
                    citations.append(
                        {
                            "objectId": hit.object_id,
                            "kind": hit.kind,
                            "score": hit.score,
                            "meta": dict(hit.meta),
                            "stateRoot": self._image.state_root,
                            "commitDigest": self._image.commit_digest,
                            "physicalDigest": self._physical_digest,
                        }
                    )

        if dspy is not None and hasattr(dspy, "Prediction"):
            return dspy.Prediction(
                passages=passages,
                citations=citations,
                state_root=self._image.state_root,
                commit_digest=self._image.commit_digest,
                physical_digest=self._physical_digest,
            )
        return KnoloPassageResult(
            passages=passages,
            citations=citations,
            state_root=self._image.state_root,
            commit_digest=self._image.commit_digest,
            physical_digest=self._physical_digest,
        )

    def __call__(self, query_or_queries: str | list[str], k: int | None = None, **kwargs: Any) -> Any:
        return self.forward(query_or_queries, k=k, **kwargs)
