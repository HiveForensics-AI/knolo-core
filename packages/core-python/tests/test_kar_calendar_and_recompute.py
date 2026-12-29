"""Regression tests for KAR calendar date, authority bounds, and dossier recomputation."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from knolo import create_kar_dossier_v5, evaluate_kar_v5
from knolo.errors import KarRunError
from knolo.jsoncanon import Json, parse_json
from knolo.kar_model import prepare_graph, prepare_image, validate_plan
from knolo.kar_session import _open_session, _why_selected

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"


def _make_plan(as_of: str) -> Json:
    return parse_json(
        json.dumps(
            {
                "version": 1,
                "anchor": {"mode": "recompute", "procedure": "member-id-v1"},
                "frontierMap": {"permits": "F_S"},
                "depth": 2,
                "cardinalityBound": 4,
                "coverageMode": "requirements",
                "requirements": {
                    "F_S": [],
                    "F_O": [],
                    "F_Q": [],
                    "F_T": [],
                    "F_A": [],
                },
                "floors": {
                    "F_S": "0",
                    "F_O": "0",
                    "F_Q": "0",
                    "F_T": "0",
                    "F_A": "0",
                },
                "profile": "minimum-cover",
                "asOf": as_of,
                "minAuthority": None,
                "bounds": {
                    "maxAnchorNodes": 4,
                    "maxClosureNodes": 8,
                    "maxClosureEdges": 8,
                    "maxFrontierEvidence": 4,
                    "maxRequirementsPerFrontier": 4,
                    "maxEvidenceBindings": 4,
                    "maxCoverVisits": 100,
                },
                "lexical": None,
            }
        )
    )


def _make_graph(binding_patch: dict[str, object]) -> Json:
    image = prepare_image([("ev-1", "Refunds are available within 30 days.")])
    binding: dict[str, object] = {
        "id": "bind-1",
        "nodeId": "node-1",
        "evidenceId": "ev-1",
        "requirements": ["req-1"],
        **binding_patch,
    }
    return parse_json(
        json.dumps(
            {
                "version": 1,
                "knowledgeRoot": image.knowledge_root,
                "provenance": {"producer": "test"},
                "nodes": [{"id": "node-1"}],
                "relations": [],
                "bindings": [binding],
            }
        )
    )


def _load_support_vector() -> tuple[bytes, dict[str, object], str, dict[str, object]]:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    case = next(row for row in manifest["cases"] if row["id"] == "support")
    return (
        bytes.fromhex(case["imageHex"]),
        copy.deepcopy(case["sidecar"]),
        case["proposition"],
        copy.deepcopy(case["plan"]),
    )


@pytest.mark.parametrize(
    "bad_date",
    [
        "2026-02-30",
        "2025-02-29",
        "2026-04-31",
        "2026-13-01",
        "2026-00-10",
        "2026-01-00",
        "1900-02-29",
        "0050-01-01",
        "\u0662\u0660\u0662\u0666-\u0660\u0666-\u0660\u0661",
    ],
)
def test_validate_plan_rejects_invalid_calendar_dates(bad_date: str) -> None:
    assert validate_plan(_make_plan(bad_date)) is None


@pytest.mark.parametrize("good_date", ["2024-02-29", "2000-02-29", "2026-06-01"])
def test_validate_plan_accepts_valid_calendar_dates(good_date: str) -> None:
    assert validate_plan(_make_plan(good_date)) is not None


@pytest.mark.parametrize(
    "patch",
    [
        {"validFrom": "2026-02-30"},
        {"validUntil": "2025-02-29"},
        {"validUntil": "2026-04-31"},
        {"validFrom": "1900-02-29"},
        {"validFrom": "0050-01-01"},
        {"authority": 9007199254740992},
        {"authority": -9007199254740992},
    ],
)
def test_prepare_graph_rejects_invalid_dates_and_unsafe_authority(
    patch: dict[str, object],
) -> None:
    assert prepare_graph(_make_graph(patch)) is None


def test_prepare_graph_accepts_valid_leap_dates_and_safe_authority() -> None:
    assert (
        prepare_graph(
            _make_graph(
                {
                    "authority": 10,
                    "validFrom": "2024-02-29",
                    "validUntil": "2026-03-31",
                }
            )
        )
        is not None
    )
    assert prepare_graph(_make_graph({"authority": 9007199254740991})) is not None
    assert prepare_graph(_make_graph({"authority": -9007199254740991})) is not None


def test_evaluate_kar_v5_rejects_invalid_calendar_date_and_unsafe_authority() -> None:
    image, sidecar, proposition, plan = _load_support_vector()

    bad_plan = copy.deepcopy(plan)
    bad_plan["asOf"] = "2026-02-30"
    res = evaluate_kar_v5(
        image,
        json.dumps(sidecar, separators=(",", ":")),
        proposition,
        json.dumps(bad_plan, separators=(",", ":")),
    )
    assert res.status == "PLAN_INVALID"

    for binding_patch in (
        {"validUntil": "2025-02-29"},
        {"authority": 9007199254740992},
    ):
        bad_sidecar = copy.deepcopy(sidecar)
        bad_sidecar["graph"]["bindings"][0].update(binding_patch)  # type: ignore[index]
        with pytest.raises(KarRunError) as exc_info:
            evaluate_kar_v5(
                image,
                json.dumps(bad_sidecar, separators=(",", ":")),
                proposition,
                json.dumps(plan, separators=(",", ":")),
            )
        assert exc_info.value.code == "KAR_GRAPH_INVALID"


def test_dossier_why_selected_requires_full_certificate_recomputation() -> None:
    image, sidecar, proposition, plan = _load_support_vector()
    sidecar_text = json.dumps(sidecar, separators=(",", ":"))
    plan_text = json.dumps(plan, separators=(",", ":"))

    dossier = create_kar_dossier_v5(image, sidecar_text, proposition, plan_text)
    assert "required for this set" in dossier.markdown

    session = _open_session(image, sidecar_text, plan_text)
    base_eval = json.loads(dossier.evaluation_json)

    # Non-object evaluation payloads fail closed without raising.
    assert _why_selected(session, proposition, Json.null()) == []
    assert _why_selected(session, proposition, Json.array([])) == []

    # Tamper certificate fields while leaving certificate.witnesses intact.
    tampered_root = copy.deepcopy(base_eval)
    tampered_root["certificate"]["roots"]["karRoot"] = "sha256-" + ("0" * 64)

    tampered_evidence = copy.deepcopy(base_eval)
    tampered_evidence["certificate"]["evidenceIds"].append("ev-tampered")

    tampered_frontiers = copy.deepcopy(base_eval)
    tampered_frontiers["certificate"]["frontiers"]["F_O"].append("ev-tampered")

    for payload in (tampered_root, tampered_evidence, tampered_frontiers):
        lines = _why_selected(session, proposition, parse_json(json.dumps(payload)))
        assert lines
        assert all("selected; necessity was not recomputed" in line for line in lines)
        assert all("contributes " not in line for line in lines)
