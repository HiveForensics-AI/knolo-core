"""Read-only V4 `.knolo` packs.

The reference is packages/core/src/pack.v4.ts. No digest in the format covers the
header flags or the schema and encoding of a section, so this reader accepts only
the values that @knolo/core writes.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import struct
import unicodedata
from typing import Any

from .errors import InvalidPackError
from .models import Pack, PackMeta, PackStats

_MAGIC = b"KNLOV4\0\0"
# magic, version, flags, header length, section count, manifest length, directory length, reserved
_PREFIX = struct.Struct("<8sHHIIIII")
_DIGEST_FIELD = 80
_FIXED_HEADER = _PREFIX.size + _DIGEST_FIELD * 2
_MAX_SECTION = 512 * 1024 * 1024
_MAX_HEADER = _MAX_SECTION
_MAX_SECTION_COUNT = 1024
_MAX_SAFE_INTEGER = 2**53 - 1
_REQUIRED_SECTIONS = ("metadata", "lexicon", "postings", "chunks", "manifest")
_SECTION_ENCODINGS = {
    **dict.fromkeys(_REQUIRED_SECTIONS, "json"),
    "postings": "raw",
    "semantic": "json",
    "claims": "json",
}
# Every profile in packages/core/src/analyzer.ts. All three use tokenize_v4().
_ANALYZER_DIGESTS = {
    "knolo-analyzer/en-technical-v1": "sha256-f7a0b8a0460160208189ba7e6a43f13969d1efa2a43b884e157f4900807baf4e",
    "knolo-analyzer/code-typescript-v1": "sha256-dda90cfe4d93d058b03dc5cbb8bf6fc93ee725a2cc2f499184f4953f07cb32cf",
    "knolo-analyzer/multilingual-general-v1": "sha256-4c8c1f5e7b713ac48325649e8da18d231527a596cecdabf1baa07e02ab49561c",
}
# The characters that `\s` matches in JavaScript.
_SPACES = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_SPACE_RUN = re.compile(f"[{_SPACES}]+")


def is_pack_v4(view: memoryview) -> bool:
    return view[: len(_MAGIC)] == _MAGIC


def mount_pack_v4(view: memoryview) -> Pack:
    """Verify every digest in a V4 pack, then read the sections that query() needs."""
    sections = _read_verified_sections(view)
    meta = _parse_meta(_parse_json(sections["metadata"], "metadata section"))
    lexicon = _parse_lexicon(_parse_json(sections["lexicon"], "lexicon section"))
    chunks = _parse_json(sections["chunks"], "chunks section")
    postings = sections["postings"]
    if len(postings) % 4:
        raise InvalidPackError("V4 postings section length is not a multiple of 4")
    if not isinstance(chunks, list) or not all(_is_chunk(chunk) for chunk in chunks):
        raise InvalidPackError("V4 chunks section has an invalid chunk")
    if len(chunks) != meta.stats.blocks:
        raise InvalidPackError("V4 chunk count does not match meta.stats.blocks")
    return Pack(
        meta=meta,
        lexicon=lexicon,
        postings=struct.unpack(f"<{len(postings) // 4}I", postings),
        blocks=tuple(chunk["text"] for chunk in chunks),
        headings=tuple(chunk.get("heading") for chunk in chunks),
        doc_ids=tuple(chunk.get("docId") for chunk in chunks),
        namespaces=tuple(chunk.get("namespace") for chunk in chunks),
        block_token_lens=tuple(chunk.get("len", 0) for chunk in chunks),
    )


def normalize_v4(text: str) -> str:
    """Fold text the way packages/core/src/tokenize.ts did for the V4 lexicon."""
    folded = "".join(
        ch for ch in unicodedata.normalize("NFKD", text) if unicodedata.category(ch)[0] != "M"
    )
    return "".join(
        ch if ch == "-" or ch in _SPACES or unicodedata.category(ch)[0] in "LN" else " "
        for ch in folded.lower()
    )


def tokenize_v4(text: str) -> list[str]:
    """Split text into V4 lexicon terms. A hyphen stays inside its term."""
    return [term for term in _SPACE_RUN.split(normalize_v4(text)) if term]


def _read_verified_sections(view: memoryview) -> dict[str, bytes]:
    if len(view) < _FIXED_HEADER:
        raise InvalidPackError("V4 pack header is truncated")
    _, version, flags, header_length, count, manifest_length, directory_length, reserved = (
        _PREFIX.unpack_from(view)
    )
    if version != 4:
        raise InvalidPackError(f"unsupported V4 pack format version: {version}")
    if flags or reserved:
        raise InvalidPackError("unsupported V4 pack header flags")
    if not _FIXED_HEADER <= header_length <= _MAX_HEADER or not 1 <= count <= _MAX_SECTION_COUNT:
        raise InvalidPackError("V4 pack header is out of bounds")
    directory_start = _FIXED_HEADER + manifest_length
    if directory_start + directory_length != header_length or header_length > len(view):
        raise InvalidPackError("V4 pack header length is invalid or the pack is truncated")

    manifest_bytes = bytes(view[_FIXED_HEADER:directory_start])
    if _stored_digest(view, 0) != _digest(manifest_bytes):
        raise InvalidPackError("V4 manifest digest mismatch")
    manifest = _parse_json(manifest_bytes, "manifest")
    directory = _parse_json(bytes(view[directory_start:header_length]), "section directory")
    if (
        not isinstance(manifest, dict)
        or manifest.get("version") != 4
        or not isinstance(manifest.get("sources"), list)
    ):
        raise InvalidPackError("V4 manifest is invalid")
    if not isinstance(directory, list) or len(directory) != count:
        raise InvalidPackError("V4 section directory is invalid")

    sections: dict[str, bytes] = {}
    ranges: list[tuple[int, int, str]] = []
    for entry in directory:
        name, offset, length = _check_entry(entry, header_length, len(view))
        if name in sections:
            raise InvalidPackError(f"duplicate V4 section: {name}")
        payload = bytes(view[offset : offset + length])
        if entry.get("digest") != _digest(payload):
            raise InvalidPackError(f"V4 section digest mismatch: {name}")
        sections[name] = payload
        ranges.append((offset, offset + length, name))

    ranges.sort(key=lambda item: item[0])
    for (_, end, left), (start, _, right) in zip(ranges, ranges[1:]):
        if start < end:
            raise InvalidPackError(f"overlapping V4 sections: {left} and {right}")
    section_end = max(end for _, end, _ in ranges)
    if _stored_digest(view, _DIGEST_FIELD) != _digest(view[header_length:section_end]):
        raise InvalidPackError("V4 pack digest mismatch")
    for name in _REQUIRED_SECTIONS:
        if name not in sections:
            raise InvalidPackError(f"missing required V4 section: {name}")
    if sections["manifest"] != manifest_bytes:
        raise InvalidPackError("V4 manifest section does not match the header manifest")
    return sections


def _check_entry(entry: Any, header_length: int, total: int) -> tuple[str, int, int]:
    if not isinstance(entry, dict):
        raise InvalidPackError("V4 section directory entry must be an object")
    name, required = entry.get("name"), entry.get("required")
    offset, length = entry.get("offset"), entry.get("length")
    if not isinstance(name, str) or not name or not isinstance(required, bool):
        raise InvalidPackError("V4 section directory entry is invalid")
    if name not in _SECTION_ENCODINGS:
        if required:
            raise InvalidPackError(f"unsupported required V4 section: {name}")
    elif not _is_int_in(entry.get("schema"), 1, 1) or entry.get("encoding") != _SECTION_ENCODINGS[name]:
        raise InvalidPackError(f"unsupported V4 section schema or encoding: {name}")
    if (
        not _is_int_in(offset, header_length, total)
        or not _is_int_in(length, 0, _MAX_SECTION)
        or length > total - offset
    ):
        raise InvalidPackError(f"V4 section is out of bounds or the pack is truncated: {name}")
    return name, offset, length


def _parse_meta(payload: Any) -> PackMeta:
    if not isinstance(payload, dict) or not _is_int_in(payload.get("version"), 4, 4):
        raise InvalidPackError("V4 metadata version must be 4")
    stats = payload.get("stats")
    if not isinstance(stats, dict) or not all(
        _is_int_in(stats.get(key), 0) for key in ("docs", "blocks", "terms")
    ):
        raise InvalidPackError("V4 metadata stats are invalid")
    average = stats.get("avgBlockLen")
    if average is not None:
        if isinstance(average, bool) or not isinstance(average, (int, float)):
            raise InvalidPackError("V4 metadata avgBlockLen must be a number")
        if not 0 <= average <= _MAX_SAFE_INTEGER or not math.isfinite(average):
            raise InvalidPackError("V4 metadata avgBlockLen is out of range")
        average = float(average)
    analyzer = payload.get("analyzer")
    if analyzer is not None:
        # Another term rule would silently miss hits, so refuse to guess.
        name = analyzer.get("id") if isinstance(analyzer, dict) else None
        known = _ANALYZER_DIGESTS.get(name) if isinstance(name, str) else None
        if known is None or analyzer.get("digest") != known:
            raise InvalidPackError(f"unsupported V4 analyzer profile: {name!r}")
    return PackMeta(
        version=4,
        stats=PackStats(
            docs=stats["docs"],
            blocks=stats["blocks"],
            terms=stats["terms"],
            avg_block_len=average,
        ),
    )


def _parse_lexicon(payload: Any) -> dict[str, int]:
    if not isinstance(payload, list):
        raise InvalidPackError("V4 lexicon must be a JSON array")
    lexicon: dict[str, int] = {}
    for entry in payload:
        if (
            not isinstance(entry, list)
            or len(entry) != 2
            or not isinstance(entry[0], str)
            or not _is_int_in(entry[1], 1)
            or entry[0] in lexicon
        ):
            raise InvalidPackError("V4 lexicon entries must be unique [term, id] pairs")
        lexicon[entry[0]] = entry[1]
    if len(set(lexicon.values())) != len(lexicon):
        raise InvalidPackError("V4 lexicon term ids must be unique")
    return lexicon


def _is_chunk(value: Any) -> bool:
    return (
        isinstance(value, dict)
        and isinstance(value.get("text"), str)
        and all(
            value.get(key) is None or isinstance(value[key], str)
            for key in ("heading", "docId", "namespace")
        )
        and ("len" not in value or _is_int_in(value["len"], 0))
    )


def _parse_json(raw: bytes, label: str) -> Any:
    try:
        return json.loads(raw.decode("utf-8"), parse_constant=_reject_constant)
    except (ValueError, RecursionError) as exc:
        raise InvalidPackError(f"V4 {label} is not valid UTF-8 JSON") from exc


def _reject_constant(token: str) -> Any:
    raise ValueError(f"{token} is not JSON")


def _stored_digest(view: memoryview, offset: int) -> str:
    start = _PREFIX.size + offset
    return bytes(view[start : start + _DIGEST_FIELD]).rstrip(b"\0").decode("latin-1")


def _digest(data: bytes | memoryview) -> str:
    return f"sha256-{hashlib.sha256(data).hexdigest()}"


def _is_int_in(value: Any, minimum: int, maximum: int = _MAX_SAFE_INTEGER) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and minimum <= value <= maximum
