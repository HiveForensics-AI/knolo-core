"""KITE replay sorts names by UTF-16 code units, like core's deriveKiteWorld."""

from __future__ import annotations

import json

from knolo import derive_kite_world, replay_kite_certificate
from knolo.kite import certificate_json

ROCKET = "\U0001F680launch-plan.md"  # UTF-16 starts 0xD83D
FULLWIDTH = "（draft）approval.md"  # UTF-16 starts 0xFF08
DIGEST = "sha256-" + "ab" * 32


def _world() -> dict:
    return {
        "format": "knolo-kite-world-1",
        "question": "Can contractor A access production?",
        "asOf": None,
        "stateRoot": DIGEST,
        "semanticRoot": None,
        "obligations": [
            {
                "id": "approval",
                "kind": "evidence",
                "met": True,
                "hitIds": ["hit-approval"],
                "sources": [ROCKET, FULLWIDTH],
            },
            {
                "id": "exception",
                "kind": "qualification",
                "met": True,
                "hitIds": ["hit-exception"],
                "sources": ["exception.md"],
            },
            {"id": "policy", "kind": "authority", "met": False, "hitIds": [], "sources": []},
        ],
        "rules": {
            "format": "knolo-kite-rules-1",
            "proposition": "contractor access",
            "support": ["exception"],
            "oppose": ["policy"],
            "require": ["approval"],
            "conflicts": [{"left": "exception", "right": "policy"}],
            "completeness": [{"id": "register", "collection": "approvals", "obligationId": "approval"}],
        },
        "completeness": {
            "format": "knolo-kite-completeness-1",
            "declarations": [{"id": "register", "collection": "approvals", "signed": True}],
        },
        "changes": [],
        "bounds": {"maxGraphNodes": 5000, "maxVariants": 2048, "maxCounterfactualChanges": 2, "maxRetrievals": 64},
    }


# deriveKiteWorld(_world()) from @knolo/core, written out as a certificate.
CORE_CERTIFICATE = {
    "agrees": True,
    "asOf": None,
    "baseWorld": "SUPPORTED_CLOSED",
    "counterfactualChanges": 0,
    "format": "knolo-kite-certificate-1",
    "invarianceRoot": "sha256-b34517930b036a02cd9c91527ebefe096e0df558ef59ad7bf1dee2010a26bb52",
    "met": ["approval", "exception"],
    "negativeCollections": ["approvals"],
    "obligationIds": ["approval", "exception", "policy"],
    "question": "Can contractor A access production?",
    "semanticRoot": None,
    "sourcePartitions": ["exception.md", ROCKET, FULLWIDTH],
    "stateRoot": DIGEST,
    "unmet": ["policy"],
    "variantsChecked": 1,
    "verdict": "WARRANTED_IN_SCOPE",
    "witness": None,
    "worldsChecked": 1,
}


def test_source_partitions_and_invariance_root_match_core() -> None:
    derived = derive_kite_world(json.dumps(_world()))
    assert derived.source_partitions == CORE_CERTIFICATE["sourcePartitions"]
    assert derived.invariance_root == CORE_CERTIFICATE["invarianceRoot"]


def test_core_certificate_replays() -> None:
    verdict = replay_kite_certificate(json.dumps(_world()), json.dumps(CORE_CERTIFICATE))
    assert verdict.ok, verdict.message


def test_python_certificate_is_byte_identical_to_core() -> None:
    derived = derive_kite_world(json.dumps(_world()))
    expected = json.dumps(CORE_CERTIFICATE, separators=(",", ":"), ensure_ascii=False)
    assert certificate_json(derived) == expected


def test_obligation_ids_and_collections_use_the_same_order() -> None:
    world = _world()
    world["obligations"][0]["id"] = FULLWIDTH
    world["obligations"][1]["id"] = ROCKET
    world["rules"]["support"] = [ROCKET]
    world["rules"]["require"] = [FULLWIDTH]
    world["rules"]["conflicts"] = [{"left": ROCKET, "right": "policy"}]
    world["rules"]["completeness"] = [
        {"id": "register", "collection": FULLWIDTH, "obligationId": FULLWIDTH},
        {"id": "ledger", "collection": ROCKET, "obligationId": "policy"},
    ]
    world["completeness"]["declarations"] = [{"id": "register", "collection": FULLWIDTH, "signed": True}]
    derived = derive_kite_world(json.dumps(world))
    assert derived.obligation_ids == ["policy", ROCKET, FULLWIDTH]
    assert derived.negative_collections == [ROCKET, FULLWIDTH]
