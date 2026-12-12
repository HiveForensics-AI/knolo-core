"""Fail-closed integrity and cross-runtime parity tests for Python KAR verification."""

from __future__ import annotations

import json
import struct
from pathlib import Path

import pytest

from knolo import (
    KarRunError,
    create_kar_dossier_v5,
    evaluate_kar_v5,
    replay_kite_certificate,
    verify_kar_dossier_v5,
    verify_kar_v5,
)
from knolo.jsoncanon import JsonError, parse_json
from knolo.kar_model import _is_date, floor_micros, prepare_image
from knolo.v5 import _cbor_encode, _digest_bytes, _digest_domain, mount_knowledge_image_v5

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"
KITE_PUBLIC_WORLDS = Path(__file__).resolve().parent / "fixtures" / "kite-public-worlds.json"


@pytest.fixture(scope="module")
def support_fixture() -> tuple[bytes, dict, dict, str]:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    case = next(item for item in manifest["cases"] if item["id"] == "support")
    return (
        bytes.fromhex(case["imageHex"]),
        case["sidecar"],
        case["plan"],
        case["proposition"],
    )


def _dump(value: object) -> str:
    return json.dumps(value, separators=(",", ":"))


def _build_duplicate_object_v5_image() -> bytes:
    raw_bytes = b"duplicate evidence text"
    meta = {"source": "doc.md"}
    kind = "chunk"
    obj_id = _digest_domain("object", _cbor_encode({"kind": kind, "bytes": raw_bytes, "meta": meta}))
    record = {"id": obj_id, "kind": kind, "bytes": raw_bytes, "meta": meta}
    object_payload = _cbor_encode([record, record])
    event_payload = _cbor_encode([])
    commit = {
        "version": 1,
        "parents": [],
        "transactionRoot": _digest_domain(
            "transaction-root",
            _cbor_encode(
                {
                    "transactionId": _digest_domain("transaction", b""),
                    "objectIds": [obj_id, obj_id],
                    "eventIds": [],
                }
            ),
        ),
        "objectRoot": _digest_domain("object-root", _cbor_encode([obj_id, obj_id])),
        "eventRoot": _digest_domain("event-root", _cbor_encode([])),
        "views": {},
        "schemaRoot": _digest_domain("schema", _cbor_encode({"version": 1})),
        "policyRoot": _digest_domain("policy", _cbor_encode({"default": "deny"})),
        "runtimeContract": _digest_domain("runtime", _cbor_encode({"format": 5, "codec": "cbor-v1"})),
        "sequence": 1,
        "actor": "test",
        "objectSegmentDigest": _digest_domain("segment", object_payload),
        "eventSegmentDigest": _digest_domain("segment", event_payload),
    }
    commit_payload = _cbor_encode(commit)
    commit_digest = _digest_domain("commit", commit_payload)
    state_root = _digest_domain("state", _digest_bytes(commit_digest))

    def encode_segment(seg_kind: int, payload: bytes) -> bytes:
        header = bytearray(48)
        header[0:4] = b"KSEG"
        header[4] = seg_kind
        header[5] = 1
        struct.pack_into("<H", header, 6, 0)
        struct.pack_into("<Q", header, 8, len(payload))
        header[16:48] = _digest_bytes(_digest_domain("segment", payload))
        return bytes(header) + payload

    seg1 = encode_segment(1, object_payload)
    seg2 = encode_segment(2, event_payload)
    seg3 = encode_segment(3, commit_payload)
    data_start = 16 + 128 * 2
    commit_offset = data_start + len(seg1) + len(seg2)
    superblock = bytearray(128)
    superblock[0:8] = b"KNLOSB1\x00"
    struct.pack_into("<QQQ", superblock, 8, 1, commit_offset, len(seg3))
    superblock[32:64] = _digest_bytes(commit_digest)
    superblock[64:96] = _digest_bytes(state_root)
    superblock[96:128] = _digest_bytes(_digest_domain("superblock", bytes(superblock[:96])))
    header = b"KNLOV5\x00\x00" + struct.pack("<HHHH", 5, 0, 128, 0)
    return header + bytes(superblock) + bytes(128) + seg1 + seg2 + seg3


@pytest.mark.parametrize("bad_proposition", [None, 123, False, ["forged"], {"text": "forged"}])
def test_verify_kar_rejects_non_string_proposition_in_envelope(
    support_fixture: tuple[bytes, dict, dict, str], bad_proposition: object
) -> None:
    image, sidecar, plan, proposition = support_fixture
    evaluation = evaluate_kar_v5(image, _dump(sidecar), proposition, _dump(plan))
    tampered = json.loads(evaluation.json)
    tampered["proposition"] = bad_proposition

    verdict = verify_kar_v5(image, _dump(sidecar), proposition, _dump(plan), _dump(tampered))
    assert not verdict.ok
    assert verdict.code == "KAR_RESULT_MISMATCH"
    assert verdict.reason == "proposition mismatch"


@pytest.mark.parametrize(
    ("patch", "expected_reason"),
    [
        ({"api": "production"}, "api mismatch"),
        ({"api": None}, "api mismatch"),
        ({"version": "kar-2-proven"}, "version mismatch"),
        ({"version": 1}, "version mismatch"),
        ({"claimProven": True}, "unexpected evaluation envelope field"),
        ({"statusStatement": "Claim proven"}, "unexpected evaluation envelope field"),
    ],
)
def test_verify_kar_rejects_forged_api_version_and_extra_envelope_fields(
    support_fixture: tuple[bytes, dict, dict, str],
    patch: dict[str, object],
    expected_reason: str,
) -> None:
    image, sidecar, plan, proposition = support_fixture
    evaluation = evaluate_kar_v5(image, _dump(sidecar), proposition, _dump(plan))
    tampered = {**json.loads(evaluation.json), **patch}

    verdict = verify_kar_v5(image, _dump(sidecar), proposition, _dump(plan), _dump(tampered))
    assert not verdict.ok
    assert verdict.code == "KAR_RESULT_MISMATCH"
    assert verdict.reason == expected_reason


def test_verify_kar_accepts_raw_certificate_and_minimal_envelope(
    support_fixture: tuple[bytes, dict, dict, str],
) -> None:
    image, sidecar, plan, proposition = support_fixture
    evaluation = evaluate_kar_v5(image, _dump(sidecar), proposition, _dump(plan))
    raw_certificate = json.loads(evaluation.json)["certificate"]

    assert verify_kar_v5(image, _dump(sidecar), proposition, _dump(plan), _dump(raw_certificate)).ok
    assert verify_kar_v5(
        image, _dump(sidecar), proposition, _dump(plan), _dump({"certificate": raw_certificate})
    ).ok


def test_verify_kar_rejects_nested_and_malformed_certificate_wrappers(
    support_fixture: tuple[bytes, dict, dict, str],
) -> None:
    image, sidecar, plan, proposition = support_fixture
    evaluation = evaluate_kar_v5(image, _dump(sidecar), proposition, _dump(plan))
    parsed = json.loads(evaluation.json)
    raw_certificate = parsed["certificate"]

    nested = {
        **parsed,
        "certificate": {
            "certificate": raw_certificate,
            "status": "FORGED",
            "proposition": "FORGED",
        },
    }
    verdict = verify_kar_v5(image, _dump(sidecar), proposition, _dump(plan), _dump(nested))
    assert not verdict.ok
    assert verdict.code == "KAR_RESULT_INVALID"

    for bad_cert in (None, 123, "not-an-object", []):
        malformed = {**raw_certificate, "certificate": bad_cert}
        bad_verdict = verify_kar_v5(
            image, _dump(sidecar), proposition, _dump(plan), _dump(malformed)
        )
        assert not bad_verdict.ok
        assert bad_verdict.code == "KAR_RESULT_INVALID"

    deeply_nested_json = '{"certificate":' * 1100 + _dump(raw_certificate) + "}" * 1100
    deep_verdict = verify_kar_v5(
        image, _dump(sidecar), proposition, _dump(plan), deeply_nested_json
    )
    assert not deep_verdict.ok
    assert deep_verdict.code == "KAR_RESULT_INVALID"


@pytest.mark.parametrize("bad_date", ["٢٠٢٠-٠١-٠١", "٢٠٢٦-٠١-٠١", "²⁰²⁶-⁰¹-⁰¹", "२०२६-०१-०१"])
def test_non_ascii_dates_are_rejected_and_cannot_bypass_temporal_gates(
    support_fixture: tuple[bytes, dict, dict, str], bad_date: str
) -> None:
    assert not _is_date(bad_date)
    image, sidecar, plan, proposition = support_fixture

    # Expired binding written with non-ASCII digits must fail closed as KAR_GRAPH_INVALID,
    # never compare greater than ASCII asOf via UTF-16 code-unit ordering.
    tampered_sidecar = json.loads(_dump(sidecar))
    tampered_sidecar["graph"]["bindings"][0]["validUntil"] = bad_date
    with pytest.raises(KarRunError) as exc_info:
        evaluate_kar_v5(image, _dump(tampered_sidecar), proposition, _dump(plan))
    assert exc_info.value.code == "KAR_GRAPH_INVALID"

    # Non-ASCII plan asOf must fail closed as PLAN_INVALID, never bypass future validFrom.
    future_sidecar = json.loads(_dump(sidecar))
    future_sidecar["graph"]["bindings"][0]["validFrom"] = "2099-01-01"
    tampered_plan = json.loads(_dump(plan))
    tampered_plan["asOf"] = bad_date
    result = evaluate_kar_v5(image, _dump(future_sidecar), proposition, _dump(tampered_plan))
    assert result.status == "PLAN_INVALID"
    assert result.selected_len == 0


@pytest.mark.parametrize(
    "bad_floor",
    ["١.٠", "١", "¹", "1.²", "1.", ".5", "0.1234567", "9" * 5000, "-1", ""],
)
def test_floor_micros_and_plan_validation_reject_non_ascii_trailing_dot_and_oversized_floors(
    support_fixture: tuple[bytes, dict, dict, str], bad_floor: str
) -> None:
    assert floor_micros(bad_floor) is None

    image, sidecar, plan, proposition = support_fixture
    tampered_plan = json.loads(_dump(plan))
    tampered_plan["floors"]["F_S"] = bad_floor
    result = evaluate_kar_v5(image, _dump(sidecar), proposition, _dump(tampered_plan))
    assert result.status == "PLAN_INVALID"
    assert result.selected_len == 0


def test_floor_micros_accepts_valid_ascii_floors() -> None:
    assert floor_micros("0") == 0
    assert floor_micros("1") == 1_000_000
    assert floor_micros("0.5") == 500_000
    assert floor_micros("0.123456") == 123_456
    assert floor_micros("0" * 5000 + "1") == 1_000_000


def test_duplicate_v5_object_ids_fail_closed_in_kar_session() -> None:
    image = _build_duplicate_object_v5_image()
    mounted = mount_knowledge_image_v5(image)
    assert len(mounted.objects) == 2
    assert mounted.objects[0].id == mounted.objects[1].id

    prepared = prepare_image([(obj.id, obj.bytes.decode("utf-8")) for obj in mounted.objects])
    sidecar = {
        "version": 1,
        "stateRoot": mounted.state_root,
        "objectRoot": mounted.commit["objectRoot"],
        "commitDigest": mounted.commit_digest,
        "knowledgeRoot": prepared.knowledge_root,
        "graph": {
            "version": 1,
            "knowledgeRoot": prepared.knowledge_root,
            "provenance": {"producer": "test"},
            "nodes": [{"id": "n1"}],
            "relations": [],
            "bindings": [
                {
                    "id": "b1",
                    "nodeId": "n1",
                    "evidenceId": mounted.objects[0].id,
                    "requirements": [],
                }
            ],
        },
    }
    plan = {
        "version": 1,
        "anchor": {"mode": "recompute", "procedure": "member-id-v1"},
        "frontierMap": {},
        "depth": 1,
        "cardinalityBound": 1,
        "coverageMode": "nonempty",
        "requirements": {"F_S": [], "F_O": [], "F_Q": [], "F_T": [], "F_A": []},
        "floors": {"F_S": "0", "F_O": "0", "F_Q": "0", "F_T": "0", "F_A": "0"},
        "profile": "minimum-cover",
        "asOf": "2026-01-01",
        "minAuthority": None,
        "bounds": {
            "maxAnchorNodes": 1,
            "maxClosureNodes": 1,
            "maxClosureEdges": 1,
            "maxFrontierEvidence": 1,
            "maxRequirementsPerFrontier": 1,
            "maxEvidenceBindings": 1,
            "maxCoverVisits": 10,
        },
        "lexical": None,
    }

    with pytest.raises(KarRunError) as exc_info:
        evaluate_kar_v5(image, _dump(sidecar), "n1", _dump(plan))
    assert exc_info.value.code == "KAR_IMAGE_REJECTED"

    verdict = verify_kar_v5(image, _dump(sidecar), "n1", _dump(plan), "{}")
    assert not verdict.ok
    assert verdict.code == "KAR_IMAGE_REJECTED"

    with pytest.raises(KarRunError) as dossier_exc:
        create_kar_dossier_v5(image, _dump(sidecar), "n1", _dump(plan))
    assert dossier_exc.value.code == "KAR_IMAGE_REJECTED"


def test_deeply_nested_json_fails_closed_without_recursion_error(
    support_fixture: tuple[bytes, dict, dict, str],
) -> None:
    assert parse_json("[" * 128 + "]" * 128).kind == "array"
    with pytest.raises(JsonError, match="nesting"):
        parse_json("[" * 129 + "]" * 129)

    deep_array = "[" * 1500 + "]" * 1500
    deep_object = '{"a":' * 1500 + "1" + "}" * 1500

    for raw in (deep_array, deep_object):
        with pytest.raises(JsonError, match="nesting"):
            parse_json(raw)

    image, sidecar, plan, proposition = support_fixture
    dossier = create_kar_dossier_v5(image, _dump(sidecar), proposition, _dump(plan))

    bad_sidecar = verify_kar_v5(image, deep_object, proposition, _dump(plan), dossier.certificate_json)
    assert not bad_sidecar.ok
    assert bad_sidecar.code == "KAR_SIDECAR_INVALID"

    bad_plan = verify_kar_v5(image, _dump(sidecar), proposition, deep_object, dossier.certificate_json)
    assert not bad_plan.ok
    assert bad_plan.code == "KAR_PLAN_INVALID"

    bad_result = verify_kar_v5(image, _dump(sidecar), proposition, _dump(plan), deep_array)
    assert not bad_result.ok
    assert bad_result.code == "KAR_RESULT_INVALID"

    bad_dossier = verify_kar_dossier_v5(
        image,
        _dump(sidecar),
        proposition,
        _dump(plan),
        deep_object,
        dossier.certificate_json,
        dossier.evaluation_json,
        dossier.markdown,
    )
    assert not bad_dossier.ok
    assert bad_dossier.code == "KAR_RESULT_MISMATCH"

    worlds = json.loads(KITE_PUBLIC_WORLDS.read_text(encoding="utf-8"))
    world_json = _dump(worlds["cases"][0]["world"])
    bad_kite = replay_kite_certificate(world_json, deep_object)
    assert not bad_kite.ok
    assert bad_kite.code == "KITE_CERTIFICATE_MISMATCH"
