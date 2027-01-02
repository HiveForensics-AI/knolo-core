from __future__ import annotations

from dataclasses import dataclass, field
from collections.abc import Sequence
from typing import Any


FilterInput = str | Sequence[str] | None


@dataclass(slots=True)
class PackStats:
    docs: int
    blocks: int
    terms: int
    avg_block_len: float | None = None


@dataclass(slots=True)
class PackMeta:
    version: int
    stats: PackStats


@dataclass(slots=True)
class Pack:
    meta: PackMeta
    lexicon: dict[str, int] = field(repr=False)
    postings: tuple[int, ...] = field(repr=False)
    blocks: tuple[str, ...] = field(repr=False)
    headings: tuple[str | None, ...] = field(repr=False)
    doc_ids: tuple[str | None, ...] = field(repr=False)
    namespaces: tuple[str | None, ...] = field(repr=False)
    block_token_lens: tuple[int, ...] = field(repr=False)


@dataclass(slots=True)
class QueryOptions:
    top_k: int = 10
    min_score: float = 0.0
    namespace: FilterInput = None
    source: FilterInput = None


@dataclass(slots=True)
class Hit:
    block_id: int
    score: float
    text: str
    source: str | None = None
    namespace: str | None = None


@dataclass(slots=True)
class KnowledgeObjectV5:
    id: str
    kind: str
    bytes: bytes = field(repr=False)
    meta: dict[str, Any]

    @property
    def text(self) -> str:
        """The bytes as UTF-8 text. An invalid sequence becomes U+FFFD."""
        return self.bytes.decode("utf-8", errors="replace")


@dataclass(slots=True)
class KnowledgeImageV5:
    bytes: bytes = field(repr=False)
    state_root: str
    commit_digest: str
    commit: dict[str, Any] = field(repr=False)
    objects: tuple[KnowledgeObjectV5, ...] = field(repr=False)
    events: tuple[dict[str, Any], ...] = field(repr=False)
    segments: tuple[dict[str, Any], ...] = field(repr=False)
    active_superblock: str
    _objects_by_id: dict[str, KnowledgeObjectV5] | None = field(default=None, init=False, repr=False, compare=False)

    def get_object(self, object_id: str) -> KnowledgeObjectV5:
        """Return the object with this id, or raise KeyError."""
        if self._objects_by_id is None:
            self._objects_by_id = {obj.id: obj for obj in self.objects}
        return self._objects_by_id[object_id]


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
