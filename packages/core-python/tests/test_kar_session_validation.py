"""Input-type validation tests for Python KAR session and dossier verification."""

from __future__ import annotations

import json
from pathlib import Path

from knolo import (
    create_kar_dossier_v5,
    evaluate_kar_v5,
    verify_kar_dossier_v5,
    verify_kar_v5,
)
from knolo.errors import KarRunError

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"


def _first_case() -> tuple[bytes, str, str, str]:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    case = manifest["cases"][0]
    return (
        bytes.fromhex(case["imageHex"]),
        json.dumps(case["sidecar"], separators=(",", ":")),
        case["proposition"],
        json.dumps(case["plan"], separators=(",", ":")),
    )


def test_kar_session_fails_closed_on_non_string_and_non_bytes_inputs() -> None:
    image, sidecar, proposition, plan = _first_case()

    # Valid round-trip for evaluation, verification, and dossier verification still passes.
    evaluation = evaluate_kar_v5(image, sidecar, proposition, plan)
    assert verify_kar_v5(image, sidecar, proposition, plan, evaluation.json).ok is True
    dossier = create_kar_dossier_v5(image, sidecar, proposition, plan)
    assert (
        verify_kar_dossier_v5(
            image,
            sidecar,
            proposition,
            plan,
            dossier.manifest_json,
            dossier.certificate_json,
            dossier.evaluation_json,
            dossier.markdown,
        ).ok
        is True
    )

    # verify_kar_v5 returns structured KarVerification(ok=False) instead of raising TypeError.
    bad_image = verify_kar_v5("not-bytes", sidecar, proposition, plan, evaluation.json)  # type: ignore[arg-type]
    assert bad_image.ok is False and bad_image.code == "KAR_IMAGE_REJECTED"

    bad_sidecar = verify_kar_v5(image, None, proposition, plan, evaluation.json)  # type: ignore[arg-type]
    assert bad_sidecar.ok is False and bad_sidecar.code == "KAR_SIDECAR_INVALID"

    bad_plan = verify_kar_v5(image, sidecar, proposition, 123, evaluation.json)  # type: ignore[arg-type]
    assert bad_plan.ok is False and bad_plan.code == "KAR_PLAN_INVALID"

    bad_prop = verify_kar_v5(image, sidecar, None, plan, evaluation.json)  # type: ignore[arg-type]
    assert bad_prop.ok is False and bad_prop.code == "KAR_PLAN_INVALID"

    bad_claim = verify_kar_v5(image, sidecar, proposition, plan, None)  # type: ignore[arg-type]
    assert bad_claim.ok is False and bad_claim.code == "KAR_RESULT_INVALID"

    # verify_kar_dossier_v5 returns structured KarVerification(ok=False) on non-string artifacts.
    bad_manifest = verify_kar_dossier_v5(
        image,
        sidecar,
        proposition,
        plan,
        None,  # type: ignore[arg-type]
        dossier.certificate_json,
        dossier.evaluation_json,
    )
    assert bad_manifest.ok is False and bad_manifest.code == "KAR_RESULT_MISMATCH"

    bad_markdown = verify_kar_dossier_v5(
        image,
        sidecar,
        proposition,
        plan,
        dossier.manifest_json,
        dossier.certificate_json,
        dossier.evaluation_json,
        123,  # type: ignore[arg-type]
    )
    assert bad_markdown.ok is False and bad_markdown.code == "KAR_RESULT_MISMATCH"

    # evaluate_kar_v5 and create_kar_dossier_v5 raise KarRunError on non-string proposition.
    for fn in (evaluate_kar_v5, create_kar_dossier_v5):
        raised = False
        try:
            fn(image, sidecar, None, plan)  # type: ignore[arg-type]
        except KarRunError as err:
            raised = err.code == "KAR_PLAN_INVALID"
        assert raised is True
