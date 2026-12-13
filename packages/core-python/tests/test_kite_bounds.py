"""KITE world bounds must stay inside the caps core enforces (KITE_BOUNDS)."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from knolo import derive_kite_world, replay_kite_certificate
from knolo.kite import certificate_json

KITE_PUBLIC_WORLDS = Path(__file__).resolve().parent / "fixtures" / "kite-public-worlds.json"
CAPS = {
    "maxCounterfactualChanges": 2,
    "maxGraphNodes": 5000,
    "maxRetrievals": 64,
    "maxVariants": 2048,
}


def _world() -> dict:
    worlds = json.loads(KITE_PUBLIC_WORLDS.read_text(encoding="utf-8"))
    return copy.deepcopy(worlds["cases"][0]["world"])


def test_bounds_at_the_core_caps_and_at_one_still_derive() -> None:
    for value in ("cap", 1):
        world = _world()
        world["bounds"] = {key: cap if value == "cap" else 1 for key, cap in CAPS.items()}
        derived = derive_kite_world(json.dumps(world))
        assert replay_kite_certificate(json.dumps(world), certificate_json(derived)).ok


@pytest.mark.parametrize("key", sorted(CAPS))
@pytest.mark.parametrize("delta", ["zero", "over"])
def test_bounds_outside_the_core_caps_are_rejected(key: str, delta: str) -> None:
    world = _world()
    certificate = certificate_json(derive_kite_world(json.dumps(world)))
    world["bounds"][key] = 0 if delta == "zero" else CAPS[key] + 1
    with pytest.raises(ValueError, match=f"{key} must be an integer from 1 to {CAPS[key]}"):
        derive_kite_world(json.dumps(world))
    replayed = replay_kite_certificate(json.dumps(world), certificate)
    assert not replayed.ok
    assert replayed.code == "KITE_CERTIFICATE_MISMATCH"
    assert "from 1 to" in replayed.message


def test_world_cannot_request_an_exponential_counterfactual_search() -> None:
    world = _world()
    obligation_ids = [item["id"] for item in world["obligations"]]
    world["changes"] = [
        {
            "id": f"change-{index:02d}",
            "kind": "retract" if index % 2 else "amend",
            "obligationId": obligation_ids[index % len(obligation_ids)],
        }
        for index in range(16)
    ]
    # 2^16 subsets fit under maxVariants, so an uncapped replay enumerates all of them.
    world["bounds"]["maxCounterfactualChanges"] = 16
    world["bounds"]["maxVariants"] = 2**16
    with pytest.raises(ValueError, match="must be an integer from 1 to"):
        derive_kite_world(json.dumps(world))
