"""Cross-runtime parity regression for KAR supplied anchor witness ordering."""

from __future__ import annotations

import copy
import json
from pathlib import Path

from knolo import evaluate_kar_v5, verify_kar_v5
from knolo.kar_model import AnchorSupplied, WitnessRecord, anchor_root, resolve_anchor

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"

TS_SUPPORT_ANCHOR_NODE = (
    "sha256-ca9862ca023562276ebeeaf7b94f0c57215b461943ad3ed5e068943b417e17f8"
)
TS_SUPPORT_ANCHOR_ROOT = (
    "sha256-b59af90b2aace7ca0c396d89d4f6616d5743da2edab851a6474154da532a3256"
)
TS_SUPPORT_KAR_ROOT_OMITTED_FIRST = (
    "sha256-bfbcf0d9b2845137ac5c9ac09470fc8166af5a62e8d3b56dba26a0bb3e749fec"
)
TS_SUPPORT_KAR_ROOT_EMPTY_FIRST = (
    "sha256-85747a17e9ab06c8f13cba42a8d1fbacd45e94edd4d9fc5f32d5559fcc740172"
)


def test_resolve_anchor_orders_omitted_query_term_before_empty_string() -> None:
    first, rejected_a = resolve_anchor(
        "q",
        ["n1"],
        AnchorSupplied(
            witness=[
                WitnessRecord(node_id="n1", query_term=None),
                WitnessRecord(node_id="n1", query_term=""),
            ]
        ),
    )
    second, rejected_b = resolve_anchor(
        "q",
        ["n1"],
        AnchorSupplied(
            witness=[
                WitnessRecord(node_id="n1", query_term=""),
                WitnessRecord(node_id="n1", query_term=None),
            ]
        ),
    )
    assert not rejected_a
    assert not rejected_b
    assert first == second
    assert first.witness == [
        WitnessRecord(node_id="n1", query_term=None),
        WitnessRecord(node_id="n1", query_term=""),
    ]
    assert anchor_root(first) == anchor_root(second)


def test_evaluate_kar_v5_anchor_root_matches_typescript_for_witness_permutations() -> None:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    support = next(case for case in manifest["cases"] if case["id"] == "support")
    image = bytes.fromhex(support["imageHex"])
    sidecar = json.dumps(support["sidecar"], separators=(",", ":"))
    proposition = support["proposition"]

    plan_a = copy.deepcopy(support["plan"])
    plan_a["anchor"] = {
        "mode": "supplied",
        "witness": [
            {"nodeId": TS_SUPPORT_ANCHOR_NODE},
            {"nodeId": TS_SUPPORT_ANCHOR_NODE, "queryTerm": ""},
        ],
    }
    plan_b = copy.deepcopy(support["plan"])
    plan_b["anchor"] = {
        "mode": "supplied",
        "witness": [
            {"nodeId": TS_SUPPORT_ANCHOR_NODE, "queryTerm": ""},
            {"nodeId": TS_SUPPORT_ANCHOR_NODE},
        ],
    }

    plan_a_json = json.dumps(plan_a, separators=(",", ":"))
    plan_b_json = json.dumps(plan_b, separators=(",", ":"))

    eval_a = evaluate_kar_v5(image, sidecar, proposition, plan_a_json)
    eval_b = evaluate_kar_v5(image, sidecar, proposition, plan_b_json)

    roots_a = json.loads(eval_a.json)["certificate"]["roots"]
    roots_b = json.loads(eval_b.json)["certificate"]["roots"]

    assert roots_a["anchorRoot"] == TS_SUPPORT_ANCHOR_ROOT
    assert roots_b["anchorRoot"] == TS_SUPPORT_ANCHOR_ROOT
    assert eval_a.kar_root == TS_SUPPORT_KAR_ROOT_OMITTED_FIRST
    assert eval_b.kar_root == TS_SUPPORT_KAR_ROOT_EMPTY_FIRST

    assert verify_kar_v5(image, sidecar, proposition, plan_a_json, eval_a.json).ok
    assert verify_kar_v5(image, sidecar, proposition, plan_b_json, eval_b.json).ok
