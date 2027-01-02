from __future__ import annotations

import math
from dataclasses import dataclass
from collections.abc import Sequence
from typing import Any


FilterInput = str | Sequence[str] | None


def _require_int(value: Any, name: str, *, minimum: int = 0) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        raise ValueError(f"{name} must be an integer >= {minimum}")


def _require_finite_number(
    value: Any, name: str, *, minimum: float | None = None
) -> None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite number")
    try:
        numeric = float(value)
    except OverflowError as exc:
        raise ValueError(f"{name} must be a finite number") from exc
    if not math.isfinite(numeric):
        raise ValueError(f"{name} must be a finite number")
    if numeric == 0.0 and math.copysign(1.0, numeric) < 0.0:
        raise ValueError(f"{name} must not be -0.0")
    if minimum is not None and numeric < minimum:
        raise ValueError(f"{name} must be >= {minimum}")


def _validate_filter_input(value: Any, name: str) -> None:
    if value is None or isinstance(value, str):
        return
    if isinstance(value, (bytes, bytearray, memoryview, range)) or not isinstance(
        value, Sequence
    ):
        raise ValueError(f"{name} must be None, a str, or a sequence of str")
    for item in value:
        if not isinstance(item, str):
            raise ValueError(f"{name} entries must be str")


@dataclass(slots=True)
class PackStats:
    docs: int
    blocks: int
    terms: int
    avg_block_len: float | None = None

    def __post_init__(self) -> None:
        _require_int(self.docs, "docs", minimum=0)
        _require_int(self.blocks, "blocks", minimum=0)
        _require_int(self.terms, "terms", minimum=0)
        if self.avg_block_len is not None:
            _require_finite_number(self.avg_block_len, "avg_block_len", minimum=0.0)


@dataclass(slots=True)
class PackMeta:
    version: int
    stats: PackStats

    def __post_init__(self) -> None:
        _require_int(self.version, "version", minimum=1)
        if not isinstance(self.stats, PackStats):
            raise ValueError("stats must be a PackStats instance")


@dataclass(slots=True)
class Pack:
    meta: PackMeta
    lexicon: dict[str, int]
    postings: tuple[int, ...]
    blocks: tuple[str, ...]
    headings: tuple[str | None, ...]
    doc_ids: tuple[str | None, ...]
    namespaces: tuple[str | None, ...]
    block_token_lens: tuple[int, ...]


@dataclass(slots=True)
class QueryOptions:
    top_k: int = 10
    min_score: float = 0.0
    namespace: FilterInput = None
    source: FilterInput = None

    def __post_init__(self) -> None:
        _require_int(self.top_k, "top_k", minimum=1)
        _require_finite_number(self.min_score, "min_score")
        _validate_filter_input(self.namespace, "namespace")
        _validate_filter_input(self.source, "source")


@dataclass(slots=True)
class Hit:
    block_id: int
    score: float
    text: str
    source: str | None = None
    namespace: str | None = None

    def __post_init__(self) -> None:
        _require_int(self.block_id, "block_id", minimum=0)
        _require_finite_number(self.score, "score")


@dataclass(slots=True)
class KnowledgeObjectV5:
    id: str
    kind: str
    bytes: bytes
    meta: dict[str, Any]


@dataclass(slots=True)
class KnowledgeImageV5:
    bytes: bytes
    state_root: str
    commit_digest: str
    commit: dict[str, Any]
    objects: tuple[KnowledgeObjectV5, ...]
    events: tuple[dict[str, Any], ...]
    segments: tuple[dict[str, Any], ...]
    active_superblock: str


@dataclass(slots=True)
class KnowledgeImageVerificationV5:
    valid: bool
    state_root: str
    commit_digest: str
    active_superblock: str


@dataclass(slots=True)
class KnowledgeHitV5:
    object_id: str
    kind: str
    score: float
    text: str
    meta: dict[str, Any]

    def __post_init__(self) -> None:
        _require_finite_number(self.score, "score")


@dataclass(slots=True)
class KnowledgeQueryHitV5:
    object_id: str
    kind: str
    joined_object_ids: tuple[str, ...] = ()


@dataclass(slots=True)
class KnowledgeQueryResultV5:
    version: int
    state_root: str
    plan: dict[str, Any]
    plan_root: str
    hits: tuple[KnowledgeQueryHitV5, ...]
    result_root: str
