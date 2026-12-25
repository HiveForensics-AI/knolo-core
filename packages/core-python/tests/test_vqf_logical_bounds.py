"""VQF-1 decoding stays within the declared logical payload length."""

from __future__ import annotations

import hashlib
import struct
import tracemalloc

import pytest

from knolo import InvalidKnowledgeImageError, mount_knowledge_image_v5
from knolo.v5 import (
    _cbor_encode,
    _decode_vqf_event_envelope,
    _decode_vqf_object_envelope,
    _digest_domain,
)

KIND = "note"
BLOB = b"A" * (256 * 1024)
OBJECT_ID = _digest_domain("object", _cbor_encode({"kind": KIND, "bytes": BLOB, "meta": {}}))
ZERO = "sha256-" + "00" * 32


def _vuf(value: int) -> bytes:
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        out.append(byte | (0x80 if value else 0))
        if not value:
            return bytes(out)


def _field(raw: bytes) -> bytes:
    return _vuf(len(raw)) + raw


def _envelope(codec_kind: int, body: bytes, logical_length: int) -> bytes:
    return (
        b"VQF1" + bytes([1, codec_kind]) + b"\x00\x00"
        + struct.pack("<QQ", logical_length, len(body))
        + hashlib.sha256(b"knolo:vqf-physical:v1\0" + body).digest()
        + body
    )


def _object_envelope(records: int, logical_length: int) -> bytes:
    """Every record points at the same blob, which is legal VQF deduplication."""
    record = _vuf(0) + b"\x01" + _vuf(0) + b"\x00" + _vuf(0) + _field(b"\xa0") + _field(b"\xa0")
    body = (
        bytes([1, 0])
        + _field(_vuf(1) + bytes.fromhex(OBJECT_ID[7:]))
        + _field(_vuf(1) + _field(KIND.encode()))
        + _vuf(1) + _field(BLOB)
        + _vuf(records) + record * records
    )
    return _envelope(1, body, logical_length)


def _honest_object_length(records: int) -> int:
    return len(_cbor_encode([{"bytes": BLOB, "id": OBJECT_ID, "kind": KIND, "meta": {}}] * records))


def _segment(kind: int, flags: int, payload: bytes, digest: bytes) -> bytes:
    return b"KSEG" + struct.pack("<BBHQ", kind, 1, flags, len(payload)) + digest + payload


def _image_with_object_envelope(envelope: bytes) -> bytes:
    events = b"\x80"
    event_digest = hashlib.sha256(b"knolo:segment:v1\0" + events).digest()
    object_digest = bytes(32)
    commit = _cbor_encode({
        "version": 1, "parents": [], "transactionRoot": ZERO, "objectRoot": ZERO, "eventRoot": ZERO,
        "views": {}, "schemaRoot": ZERO, "policyRoot": ZERO, "runtimeContract": ZERO, "sequence": 1,
        "actor": "test", "objectSegmentDigest": "sha256-" + object_digest.hex(),
        "eventSegmentDigest": "sha256-" + event_digest.hex(),
    })
    data = _segment(1, 1, envelope, object_digest) + _segment(2, 0, events, event_digest)
    commit_segment = _segment(3, 0, commit, hashlib.sha256(b"knolo:segment:v1\0" + commit).digest())
    commit_digest = _digest_domain("commit", commit)
    state_root = _digest_domain("state", bytes.fromhex(commit_digest[7:]))
    superblock = b"KNLOSB1\x00" + struct.pack("<QQQ", 1, 16 + 256 + len(data), len(commit_segment))
    superblock += bytes.fromhex(commit_digest[7:]) + bytes.fromhex(state_root[7:])
    superblock += hashlib.sha256(b"knolo:superblock:v1\0" + superblock).digest()
    header = b"KNLOV5\x00\x00" + struct.pack("<HHHH", 5, 0, 128, 0)
    return header + superblock + bytes(128) + data + commit_segment


def test_reused_blobs_with_an_honest_logical_length_still_decode() -> None:
    length = _honest_object_length(3)
    assert len(_decode_vqf_object_envelope(_object_envelope(3, length))) == length


def test_reused_blobs_cannot_expand_past_the_declared_logical_length() -> None:
    envelope = _object_envelope(64, 4096)
    tracemalloc.start()
    try:
        with pytest.raises(InvalidKnowledgeImageError) as caught:
            _decode_vqf_object_envelope(envelope)
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    # 64 x 256 KiB would be 16 MiB of logical bytes; the decoder must stop near one blob.
    assert peak < 8 * len(envelope), f"decoder peaked at {peak:,} bytes for a {len(envelope):,} byte envelope"
    assert "exceed the declared logical length" in str(caught.value)


def test_mount_rejects_a_reused_blob_bomb_before_expanding_it() -> None:
    image = _image_with_object_envelope(_object_envelope(64, 4096))
    with pytest.raises(InvalidKnowledgeImageError, match="exceed the declared logical length"):
        mount_knowledge_image_v5(image)


@pytest.mark.parametrize("decode, codec_kind", [(_decode_vqf_object_envelope, 1), (_decode_vqf_event_envelope, 2)])
def test_declared_logical_length_is_capped_at_the_segment_limit(decode, codec_kind) -> None:
    body = bytes([1, 0]) + _field(_vuf(0)) + _field(_vuf(0)) + (_vuf(0) + _vuf(0) if codec_kind == 1 else _vuf(0))
    with pytest.raises(InvalidKnowledgeImageError, match="exceeds the segment limit"):
        decode(_envelope(codec_kind, body, 512 * 1024 * 1024 + 1))


def test_event_digest_ordinals_cannot_expand_past_the_declared_logical_length() -> None:
    parents = 100_000
    body = (
        bytes([1, 0])
        + _field(_vuf(1) + bytes(32))
        + _field(_vuf(0))
        + _vuf(1)
        + _vuf(1) + _vuf(0) + _vuf(0) + _vuf(parents) + _vuf(0) * parents
    )
    with pytest.raises(InvalidKnowledgeImageError, match="event records exceed the declared logical length"):
        _decode_vqf_event_envelope(_envelope(2, body, 4096))
