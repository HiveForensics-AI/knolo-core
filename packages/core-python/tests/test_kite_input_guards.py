"""Input-type and key-comparison guard tests for knolo.kite."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from knolo import derive_kite_world, replay_kite_certificate
from knolo.kite import certificate_json

ROOT = Path(__file__).resolve().parents[3]
KITE_CASES = ROOT / "packages/core-rust/tests/fixtures/kite-v1/cases.json"


def _first_world_json() -> str:
    manifest = json.loads(KITE_CASES.read_text(encoding="utf-8"))
    return json.dumps(manifest["cases"][0]["world"], separators=(",", ":"))


def test_derive_and_replay_reject_non_str_inputs() -> None:
    world_text = _first_world_json()
    cert_text = certificate_json(derive_kite_world(world_text))

    with pytest.raises(ValueError, match="world_json must be a string"):
        derive_kite_world(None)  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="world_json must be a string"):
        derive_kite_world(b"{}")  # type: ignore[arg-type]

    bad_world = replay_kite_certificate(123, cert_text)  # type: ignore[arg-type]
    assert not bad_world.ok and bad_world.code == "KITE_CERTIFICATE_MISMATCH"

    bad_cert = replay_kite_certificate(world_text, None)  # type: ignore[arg-type]
    assert not bad_cert.ok and bad_cert.code == "KITE_CERTIFICATE_MISMATCH"


def test_expect_keys_rejects_comma_smuggled_key() -> None:
    manifest = json.loads(KITE_CASES.read_text(encoding="utf-8"))
    world = manifest["cases"][0]["world"]
    world["rules"]["conflicts"] = [{"left,right": "x"}]
    with pytest.raises(ValueError, match="fields must be"):
        derive_kite_world(json.dumps(world))


def test_certificate_json_rejects_non_derivation() -> None:
    with pytest.raises(TypeError, match="KiteDerivation"):
        certificate_json({})  # type: ignore[arg-type]
