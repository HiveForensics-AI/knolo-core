"""Reject VQF-1 bodies that are not the canonical encoding of their payload.

KIP-0027 gives every logical payload exactly one body per source-span flag, and
requires readers to refuse the others. Without this check one state root can be
served by many different files. The reader in ``v5`` has already validated the
body, so this pass only looks at the choices an encoder is free to get wrong:
table contents, inline or referenced strings, and blob or source-span bytes.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Sequence

from .errors import InvalidKnowledgeImageError
from .models import KnowledgeObjectV5

# A blob ordinal grows by one byte at each of these values.
_ORDINAL_BOUNDARIES = (1 << 7, 1 << 14, 1 << 21)


def require_canonical_object_body(body: bytes, objects: Sequence[KnowledgeObjectV5]) -> None:
    walk = _Walk(body)
    digest_count, strings = walk.tables()
    blob_count = walk.number()
    for _ in range(blob_count):
        walk.skip_field()
    walk.number()
    digests: set[int] = set()
    references: list[bool] = []
    ordinals: list[int] = []
    spans: list[tuple[int, int] | None] = []
    for _ in objects:
        digests.add(walk.number())
        references.append(walk.string_is_reference())
        is_span = walk.byte() == 1
        ordinals.append(walk.number())
        spans.append((ordinals[-1], walk.number()) if is_span else None)
        if is_span:
            walk.number()
        walk.skip_field()
        walk.skip_field()
    _require(len(digests) == digest_count, "digest table")
    _require_canonical_strings(strings, [item.kind for item in objects], references)
    uses_spans = body[1] == 1
    _require(spans == (_canonical_spans(objects, ordinals) if uses_spans else [None] * len(objects)), "source spans")
    _require(len(set(ordinals)) == blob_count, "blob table")


def require_canonical_event_body(body: bytes, events: Sequence[dict]) -> None:
    walk = _Walk(body)
    digest_count, strings = walk.tables()
    walk.number()
    digests: set[int] = set()
    references: list[bool] = []
    for _ in events:
        walk.number()
        digests.update((walk.number(), walk.number()))
        digests.update([walk.number() for _ in range(walk.number())])
        references.append(walk.string_is_reference())
        walk.number()
        references.append(walk.string_is_reference())
        digests.update((walk.number(), walk.number()))
        walk.skip_field()
        walk.skip_field()
    _require(len(digests) == digest_count, "digest table")
    _require_canonical_strings(strings, [event[key] for event in events for key in ("actor", "kind")], references)


def _require(condition: bool, part: str) -> None:
    if not condition:
        raise InvalidKnowledgeImageError(f"noncanonical VQF {part}")


class _Walk:
    """Steps over a body that the decoder has already bounds-checked."""

    def __init__(self, data: bytes, offset: int = 2) -> None:
        self.data = data
        self.offset = offset

    def byte(self) -> int:
        self.offset += 1
        return self.data[self.offset - 1]

    def number(self) -> int:
        value = shift = 0
        while (byte := self.byte()) & 0x80:
            value |= (byte & 0x7F) << shift
            shift += 7
        return value | byte << shift

    def field(self) -> bytes:
        length = self.number()
        self.offset += length
        return self.data[self.offset - length : self.offset]

    def skip_field(self) -> None:
        length = self.number()
        self.offset += length

    def tables(self) -> tuple[int, list[bytes]]:
        """The digest count and the string table."""
        digests = _Walk(self.field(), 0)
        strings = _Walk(self.field(), 0)
        return digests.number(), [strings.field() for _ in range(strings.number())]

    def string_is_reference(self) -> bool:
        is_reference = self.byte() == 1
        if is_reference:
            self.number()
        else:
            self.skip_field()
        return is_reference


def _number_size(value: int) -> int:
    return max(1, (value.bit_length() + 6) // 7)


def _field_size(length: int) -> int:
    return _number_size(length) + length


def _require_canonical_strings(table: list[bytes], values: Iterable[str], references: list[bool]) -> None:
    encoded = [value.encode("utf-8") for value in values]
    canonical: list[bytes] = []
    for value, uses in sorted(Counter(encoded).items()):
        size = _field_size(len(value))
        ordinal = len(canonical)
        growth = _number_size(ordinal + 1) - _number_size(ordinal)
        if uses * (size - _number_size(ordinal)) - size - growth > 0:
            canonical.append(value)
    _require(table == canonical, "string table")
    ordinals = {value: ordinal for ordinal, value in enumerate(canonical)}
    expected = [value in ordinals and _number_size(ordinals[value]) < _field_size(len(value)) for value in encoded]
    _require(references == expected, "string reference")


class _BlobTable:
    """Sizes of blob ordinals while chunks move from blobs to source spans."""

    def __init__(self, blobs: Sequence[int], count: int) -> None:
        self.references = Counter(blobs)
        self.count = self.end = count
        # The blob whose ordinal is each boundary, or `end` when there is none.
        self.boundaries = [min(boundary, count) for boundary in _ORDINAL_BOUNDARIES]
        self._next = list(range(count + 2))

    def ordinal_size(self, blob: int, boundaries: Sequence[int]) -> int:
        return 1 + sum(blob >= boundary for boundary in boundaries)

    def boundaries_without(self, blob: int) -> list[int]:
        return [
            self._kept(boundary + 1) if blob <= boundary < self.end else boundary for boundary in self.boundaries
        ]

    def remove(self, blob: int) -> None:
        self.boundaries = self.boundaries_without(blob)
        self._next[blob] = blob + 1
        self.count -= 1

    def removal_saving(self, blob: int, length: int) -> int:
        """Bytes saved by dropping an entry, including ordinals that shrink."""
        shrunk = sum(self.references[boundary] for boundary in self.boundaries if blob < boundary < self.end)
        return _field_size(length) + _number_size(self.count) - _number_size(self.count - 1) + shrunk

    def _kept(self, blob: int) -> int:
        """The first blob at or after `blob` that is still in the table."""
        while self._next[blob] != blob:
            self._next[blob] = self._next[self._next[blob]]
            blob = self._next[blob]
        return min(blob, self.end)


def _canonical_spans(objects: Sequence[KnowledgeObjectV5], ordinals: Sequence[int]) -> list[tuple[int, int] | None]:
    """KIP-0027 selection: groups of equal chunks, in record order, that shrink the body."""
    ranks = {blob: rank for rank, blob in enumerate(sorted({item.bytes for item in objects}))}
    blobs = [ranks[item.bytes] for item in objects]
    sources = {item.id: index for index, item in enumerate(objects) if item.kind == "source"}
    groups: dict[int, list[tuple[int, int, int]]] = {}
    for index, item in enumerate(objects):
        named = item.meta.get("sourceObject") if item.kind == "chunk" else None
        source = sources.get(named) if isinstance(named, str) else None
        if source is None:
            continue
        offset = objects[source].bytes.find(item.bytes)
        if offset >= 0:
            groups.setdefault(blobs[index], []).append((index, source, offset))

    table = _BlobTable(blobs, len(ranks))
    spans: list[tuple[int, int] | None] = [None] * len(objects)
    for blob, members in groups.items():
        length = len(objects[members[0][0]].bytes)
        is_removed = table.references[blob] == len(members)
        boundaries = table.boundaries_without(blob) if is_removed else table.boundaries
        saving = table.removal_saving(blob, length) if is_removed else 0
        saving += len(members) * (table.ordinal_size(blob, table.boundaries) - _number_size(length))
        for _, source, offset in members:
            saving -= table.ordinal_size(blobs[source], boundaries) + _number_size(offset)
        if saving <= 0:
            continue
        if is_removed:
            table.remove(blob)
        table.references[blob] -= len(members)
        for index, source, offset in members:
            table.references[blobs[source]] += 1
            spans[index] = (ordinals[source], offset)
    return spans
