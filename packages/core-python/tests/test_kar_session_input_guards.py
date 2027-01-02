"""Input-type guard tests for knolo.kar_session public APIs."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from knolo import (
    KarDossier,
    KarRunError,
    create_kar_dossier_v5,
    evaluate_kar_v5,
    render_kar_dossier,
    verify_kar_dossier_v5,
    verify_kar_v5,
)

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"


def _support_case() -> tuple[bytes, str, str, str]:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    case = next(c for c in manifest["cases"] if c["id"] == "support")
    return (
        bytes.fromhex(case["imageHex"]),
        json.dumps(case["sidecar"], separators=(",", ":")),
        case["proposition"],
        json.dumps(case["plan"], separators=(",", ":")),
    )


def test_evaluate_and_create_dossier_reject_non_str_and_non_bytes() -> None:
    image, sidecar, prop, plan = _support_case()
    with pytest.raises(KarRunError) as exc_img:
        evaluate_kar_v5(123, sidecar, prop, plan)  # type: ignore[arg-type]
    assert exc_img.value.code == "KAR_IMAGE_REJECTED"

    with pytest.raises(KarRunError) as exc_sidecar:
        evaluate_kar_v5(image, None, prop, plan)  # type: ignore[arg-type]
    assert exc_sidecar.value.code == "KAR_SIDECAR_INVALID"

    with pytest.raises(KarRunError) as exc_plan:
        evaluate_kar_v5(image, sidecar, prop, {})  # type: ignore[arg-type]
    assert exc_plan.value.code == "KAR_PLAN_INVALID"

    with pytest.raises(KarRunError) as exc_prop:
        evaluate_kar_v5(image, sidecar, 42, plan)  # type: ignore[arg-type]
    assert exc_prop.value.code == "KAR_PROPOSITION_INVALID"

    with pytest.raises(KarRunError) as exc_dossier_prop:
        create_kar_dossier_v5(image, sidecar, None, plan)  # type: ignore[arg-type]
    assert exc_dossier_prop.value.code == "KAR_PROPOSITION_INVALID"


def test_verify_kar_and_dossier_fail_closed_on_non_str_inputs() -> None:
    image, sidecar, prop, plan = _support_case()
    ev = evaluate_kar_v5(image, sidecar, prop, plan)
    dossier = create_kar_dossier_v5(image, sidecar, prop, plan)

    v_prop = verify_kar_v5(image, sidecar, None, plan, ev.json)  # type: ignore[arg-type]
    assert not v_prop.ok and v_prop.code == "KAR_PROPOSITION_INVALID"

    v_claim = verify_kar_v5(image, sidecar, prop, plan, 999)  # type: ignore[arg-type]
    assert not v_claim.ok and v_claim.code == "KAR_RESULT_INVALID"

    v_img = verify_kar_v5("not-bytes", sidecar, prop, plan, ev.json)  # type: ignore[arg-type]
    assert not v_img.ok and v_img.code == "KAR_IMAGE_REJECTED"

    v_manifest = verify_kar_dossier_v5(
        image, sidecar, prop, plan, 123, dossier.certificate_json, dossier.evaluation_json  # type: ignore[arg-type]
    )
    assert not v_manifest.ok and v_manifest.code == "KAR_RESULT_MISMATCH"

    v_md = verify_kar_dossier_v5(
        image,
        sidecar,
        prop,
        plan,
        dossier.manifest_json,
        dossier.certificate_json,
        dossier.evaluation_json,
        evidence_markdown=123,  # type: ignore[arg-type]
    )
    assert not v_md.ok and v_md.code == "KAR_RESULT_MISMATCH"


def test_render_kar_dossier_requires_dossier_with_str_markdown() -> None:
    with pytest.raises(TypeError):
        render_kar_dossier(None)  # type: ignore[arg-type]
    bad = KarDossier("ok", 123, "{}", "{}", "{}")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        render_kar_dossier(bad)
