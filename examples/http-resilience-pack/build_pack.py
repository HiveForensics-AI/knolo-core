#!/usr/bin/env python3
"""Deterministically build and verify examples/http-resilience-pack/http-resilience.v5."""

from __future__ import annotations

import hashlib
import json
import struct
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
sys.path.insert(0, str(REPO_ROOT / "packages" / "core-python" / "src"))

from knolo import mount_knowledge_image_v5, verify_knowledge_image_v5
from knolo.v5 import (
    _MAGIC,
    _SEGMENT_HEADER_SIZE,
    _SEGMENT_MAGIC,
    _SUPERBLOCK_MAGIC,
    _SUPERBLOCK_SIZE,
    _cbor_encode,
    _digest_bytes,
    _digest_domain,
)

CORPUS_SPECS: list[dict[str, Any]] = [
    {
        "file": "idempotency-keys.md",
        "kind": "runbook",
        "meta": {
            "source": "corpus/idempotency-keys.md",
            "topic": "idempotency",
            "severity": "critical",
            "rfc": "draft-ietf-httpapi-idempotency-key-header",
            "priority": 1,
        },
    },
    {
        "file": "retry-backoff-jitter.md",
        "kind": "runbook",
        "meta": {
            "source": "corpus/retry-backoff-jitter.md",
            "topic": "retries",
            "severity": "high",
            "rfc": "rfc9110",
            "priority": 2,
        },
    },
    {
        "file": "retry-after-headers.md",
        "kind": "runbook",
        "meta": {
            "source": "corpus/retry-after-headers.md",
            "topic": "rate-limits",
            "severity": "high",
            "rfc": "rfc9110",
            "priority": 3,
        },
    },
    {
        "file": "circuit-breaker-states.md",
        "kind": "runbook",
        "meta": {
            "source": "corpus/circuit-breaker-states.md",
            "topic": "circuit-breaker",
            "severity": "medium",
            "rfc": "none",
            "priority": 4,
        },
    },
    {
        "file": "outbox-deduplication.md",
        "kind": "checklist",
        "meta": {
            "source": "corpus/outbox-deduplication.md",
            "topic": "idempotency",
            "severity": "critical",
            "rfc": "none",
            "priority": 1,
        },
    },
]


def _encode_segment(kind: int, payload: bytes) -> bytes:
    header = bytearray(_SEGMENT_HEADER_SIZE)
    header[0:4] = _SEGMENT_MAGIC
    struct.pack_into("<BBH", header, 4, kind, 1, 0)
    struct.pack_into("<Q", header, 8, len(payload))
    header[16:48] = _digest_bytes(_digest_domain("segment", payload))
    return bytes(header) + payload


def _encode_superblock(
    generation: int,
    commit_offset: int,
    commit_length: int,
    commit_digest: str,
    state_root: str,
) -> bytes:
    out = bytearray(_SUPERBLOCK_SIZE)
    out[0:8] = _SUPERBLOCK_MAGIC
    struct.pack_into("<QQQ", out, 8, generation, commit_offset, commit_length)
    out[32:64] = _digest_bytes(commit_digest)
    out[64:96] = _digest_bytes(state_root)
    out[96:128] = _digest_bytes(_digest_domain("superblock", bytes(out[:96])))
    return bytes(out)


def build_v5_image_bytes(corpus_dir: Path | None = None) -> bytes:
    root = corpus_dir or (HERE / "corpus")
    actor = "knolo-http-resilience-pack"

    objects: list[dict[str, Any]] = []
    for spec in CORPUS_SPECS:
        raw = (root / spec["file"]).read_bytes()
        kind = spec["kind"]
        meta = dict(spec["meta"])
        obj_id = _digest_domain("object", _cbor_encode({"kind": kind, "bytes": raw, "meta": meta}))
        objects.append({"id": obj_id, "kind": kind, "bytes": raw, "meta": meta})
    objects.sort(key=lambda item: item["id"].encode("utf-8"))

    object_ids = [item["id"] for item in objects]
    transaction_id = _digest_domain(
        "transaction",
        _cbor_encode({"actor": actor, "objectIds": object_ids, "sequence": 1}),
    )

    events: list[dict[str, Any]] = []
    for index, obj in enumerate(objects, start=1):
        normalized = {
            "version": 1,
            "transactionId": transaction_id,
            "parents": [],
            "actor": actor,
            "actorCounter": index,
            "kind": "object.put",
            "target": obj["id"],
            "payload": obj["id"],
            "provenance": {"source": obj["meta"]["source"], "license": "Apache-2.0"},
        }
        event_id = _digest_domain("event", _cbor_encode(normalized))
        events.append({**normalized, "id": event_id})
    events.sort(key=lambda item: item["id"].encode("utf-8"))

    event_ids = [item["id"] for item in events]
    object_payload = _cbor_encode(objects)
    event_payload = _cbor_encode(events)
    object_segment_digest = _digest_domain("segment", object_payload)
    event_segment_digest = _digest_domain("segment", event_payload)

    transaction_root = _digest_domain(
        "transaction-root",
        _cbor_encode({"transactionId": transaction_id, "objectIds": object_ids, "eventIds": event_ids}),
    )
    object_root = _digest_domain("object-root", _cbor_encode(object_ids))
    event_root = _digest_domain("event-root", _cbor_encode(event_ids))
    views = {"lexical": _digest_domain("view", _cbor_encode({"kind": "lexical", "objectIds": object_ids}))}
    commit = {
        "version": 1,
        "parents": [],
        "transactionRoot": transaction_root,
        "objectRoot": object_root,
        "eventRoot": event_root,
        "views": views,
        "schemaRoot": _digest_domain("schema", _cbor_encode({"version": 1})),
        "policyRoot": _digest_domain("policy", _cbor_encode({"default": "deny"})),
        "runtimeContract": _digest_domain("runtime", _cbor_encode({"format": 5, "codec": "cbor-v1"})),
        "sequence": 1,
        "actor": actor,
        "objectSegmentDigest": object_segment_digest,
        "eventSegmentDigest": event_segment_digest,
    }
    commit_payload = _cbor_encode(commit)
    commit_digest = _digest_domain("commit", commit_payload)
    state_root = _digest_domain("state", _digest_bytes(commit_digest))

    object_segment = _encode_segment(1, object_payload)
    event_segment = _encode_segment(2, event_payload)
    commit_segment = _encode_segment(3, commit_payload)

    header = _MAGIC + struct.pack("<HHHH", 5, 0, _SUPERBLOCK_SIZE, 0)
    data_start = len(header) + _SUPERBLOCK_SIZE * 2
    commit_offset = data_start + len(object_segment) + len(event_segment)
    superblock_a = _encode_superblock(1, commit_offset, len(commit_segment), commit_digest, state_root)
    superblock_b = bytes(_SUPERBLOCK_SIZE)

    return header + superblock_a + superblock_b + object_segment + event_segment + commit_segment


def main() -> int:
    image_bytes = build_v5_image_bytes()
    verification = verify_knowledge_image_v5(image_bytes)
    mounted = mount_knowledge_image_v5(image_bytes)

    out_path = HERE / "http-resilience.v5"
    out_path.write_bytes(image_bytes)

    file_sha256 = "sha256-" + hashlib.sha256(image_bytes).hexdigest()
    pin = {
        "pack": "http-resilience.v5",
        "license": "Apache-2.0",
        "bytes": len(image_bytes),
        "sha256": file_sha256,
        "stateRoot": verification.state_root,
        "commitDigest": verification.commit_digest,
        "activeSuperblock": verification.active_superblock,
        "objectCount": len(mounted.objects),
        "eventCount": len(mounted.events),
    }
    (HERE / "pin.json").write_text(json.dumps(pin, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(pin, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
