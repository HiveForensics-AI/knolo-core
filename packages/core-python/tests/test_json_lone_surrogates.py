"""Raw surrogate code points in KAR and KITE JSON fail closed, like escaped ones."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from knolo import KarRunError, evaluate_kar_v5, replay_kite_certificate, verify_kar_dossier_v5, verify_kar_v5
from knolo.jsoncanon import JsonError, parse_json

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"
KITE_CASES = ROOT / "packages/core-rust/tests/fixtures/kite-v1/cases.json"
PRODUCER = '"knolo-ceg-compiler/source-v1"'


@pytest.fixture(scope="module")
def support() -> tuple[bytes, str, str, str]:
    cases = json.loads(KAR_CASES.read_text(encoding="utf-8"))["cases"]
    case = next(item for item in cases if item["id"] == "support")
    sidecar = json.dumps(case["sidecar"], separators=(",", ":"))
    plan = json.dumps(case["plan"], separators=(",", ":"))
    assert PRODUCER in sidecar
    return bytes.fromhex(case["imageHex"]), sidecar, case["proposition"], plan


@pytest.mark.parametrize("char", ["\ud800", "\udbff", "\udc00", "\udc80", "\udfff"])
def test_raw_surrogate_is_rejected_like_an_escaped_one(char: str) -> None:
    escaped = f"\\u{ord(char):04x}"
    with pytest.raises(JsonError, match="lone JSON surrogate"):
        parse_json(f'["{escaped}"]')
    with pytest.raises(JsonError, match="lone JSON surrogate"):
        parse_json(f'["{char}"]')
    with pytest.raises(JsonError, match="lone JSON surrogate"):
        parse_json(f'{{"{char}": 1}}')


def test_a_raw_surrogate_pair_is_rejected_too() -> None:
    # Two code points, as surrogatepass decoding leaves them; not one astral character.
    pair = "\ud83d\ude80"
    assert len(pair) == 2
    with pytest.raises(JsonError, match="lone JSON surrogate"):
        parse_json(f'"{pair}"')


def test_real_astral_text_still_parses() -> None:
    assert parse_json('"\U0001F680"').as_str() == "\U0001F680"
    assert parse_json('"\\ud83d\\ude80"').as_str() == "\U0001F680"


def test_verify_returns_sidecar_invalid_instead_of_raising(support) -> None:
    image, sidecar, proposition, plan = support
    claimed = evaluate_kar_v5(image, sidecar, proposition, plan).json
    tampered = sidecar.replace(PRODUCER, '"compiler\udc80"')
    verdict = verify_kar_v5(image, tampered, proposition, plan, claimed)
    assert not verdict.ok
    assert verdict.code == "KAR_SIDECAR_INVALID"
    assert "lone JSON surrogate" in verdict.reason


def test_verify_returns_plan_invalid_instead_of_raising(support) -> None:
    image, sidecar, proposition, plan = support
    claimed = evaluate_kar_v5(image, sidecar, proposition, plan).json
    tampered = plan.replace('"minimum-cover"', '"minimum-cover\ud800"')
    assert tampered != plan
    verdict = verify_kar_v5(image, sidecar, proposition, tampered, claimed)
    assert not verdict.ok
    assert verdict.code == "KAR_PLAN_INVALID"


def test_dossier_verification_fails_closed(support) -> None:
    image, sidecar, proposition, plan = support
    claimed = evaluate_kar_v5(image, sidecar, proposition, plan).json
    tampered = sidecar.replace(PRODUCER, '"compiler\udc80"')
    verdict = verify_kar_dossier_v5(image, tampered, proposition, plan, "{}", claimed, "{}")
    assert not verdict.ok
    assert verdict.code == "KAR_SIDECAR_INVALID"


def test_evaluate_raises_kar_run_error(support) -> None:
    image, sidecar, proposition, plan = support
    with pytest.raises(KarRunError) as caught:
        evaluate_kar_v5(image, sidecar.replace(PRODUCER, '"compiler\udc80"'), proposition, plan)
    assert caught.value.code == "KAR_SIDECAR_INVALID"


def test_kite_replay_names_the_surrogate() -> None:
    case = json.loads(KITE_CASES.read_text(encoding="utf-8"))["cases"][0]
    world = json.dumps(case["world"], separators=(",", ":"))
    tampered = world.replace('"Can contractor A access production?"', '"Can contractor A access production?\udc80"')
    assert tampered != world
    verdict = replay_kite_certificate(tampered, "{}")
    assert not verdict.ok
    assert verdict.code == "KITE_CERTIFICATE_MISMATCH"
    assert verdict.message == "lone JSON surrogate"
