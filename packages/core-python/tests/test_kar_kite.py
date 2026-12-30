"""Public KAR v1 and KITE v1 vectors on the Python evaluator."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from knolo import (
    create_kar_dossier_v5,
    derive_kite_world,
    evaluate_kar_v5,
    replay_kite_certificate,
    verify_kar_dossier_v5,
    verify_kar_v5,
)
from knolo.jsoncanon import canonicalize, parse_json, stringify
from knolo.kite import certificate_json

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"
KAR_EXPECTED = ROOT / "conformance/kar/v1/expected.json"
KITE_CASES = ROOT / "packages/core-rust/tests/fixtures/kite-v1/cases.json"
KITE_EXPECTED = ROOT / "conformance/kite/v1/expected.json"
KITE_PUBLIC_WORLDS = (
    Path(__file__).resolve().parent / "fixtures" / "kite-public-worlds.json"
)


def test_public_kar_v1_vectors_match() -> None:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    expected = json.loads(KAR_EXPECTED.read_text(encoding="utf-8"))
    assert expected["format"] == "kar-conformance-v1"
    assert len(manifest["cases"]) + 2 == len(expected["vectors"])
    actual = []
    support = None
    for case in manifest["cases"]:
        image = bytes.fromhex(case["imageHex"])
        sidecar = json.dumps(case["sidecar"], separators=(",", ":"))
        plan = json.dumps(case["plan"], separators=(",", ":"))
        proposition = case["proposition"]
        evaluation = evaluate_kar_v5(image, sidecar, proposition, plan)
        again = evaluate_kar_v5(image, sidecar, proposition, plan)
        assert evaluation.json == again.json
        verdict = verify_kar_v5(image, sidecar, proposition, plan, evaluation.json)
        assert verdict.ok, f"{case['id']} {verdict.code} {verdict.reason}"
        frontier = case.get("frontier")
        if not isinstance(frontier, str):
            frontier = None
        frontier_count = 0
        if frontier is not None:
            frontier_count = next(
                (len(ids) for name, ids in evaluation.frontiers if name == frontier),
                0,
            )
        record = {
            "id": case["id"],
            "status": evaluation.status,
            "code": evaluation.code,
            "verified": True,
        }
        if frontier is not None:
            record["frontier"] = frontier
        record.update(
            {
                "frontierCount": frontier_count,
                "selected": evaluation.selected_len,
                "karRoot": evaluation.kar_root,
                "knowledgeRoot": evaluation.knowledge_root,
                "semanticRoot": evaluation.semantic_root,
                "anchorMode": evaluation.anchor_mode or "",
            }
        )
        actual.append(record)
        if case["id"] == "support":
            support = (image, sidecar, plan, proposition, evaluation)
    assert support is not None
    image, sidecar, plan, proposition, evaluation = support
    tampered = _tamper_kar_root(evaluation.json)
    tamper = verify_kar_v5(image, sidecar, proposition, plan, tampered)
    actual.append(
        {
            "id": "tamper-rejection",
            "status": evaluation.status,
            "verifyOk": tamper.ok,
            "verifyCode": None if tamper.ok else tamper.code,
            "karRoot": evaluation.kar_root,
        }
    )
    dossier = create_kar_dossier_v5(image, sidecar, proposition, plan)
    dossier_again = create_kar_dossier_v5(image, sidecar, proposition, plan)
    assert dossier.manifest_json == dossier_again.manifest_json
    assert dossier.markdown == dossier_again.markdown
    honest = verify_kar_dossier_v5(
        image,
        sidecar,
        proposition,
        plan,
        dossier.manifest_json,
        dossier.certificate_json,
        dossier.evaluation_json,
        dossier.markdown,
    )
    assert honest.ok, f"{honest.code} {honest.reason}"
    tampered_markdown = dossier.markdown.replace(
        "Evidence requirements satisfied", "Claim proven", 1
    )
    markdown = verify_kar_dossier_v5(
        image,
        sidecar,
        proposition,
        plan,
        dossier.manifest_json,
        dossier.certificate_json,
        dossier.evaluation_json,
        tampered_markdown,
    )
    actual.append(
        {
            "id": "dossier-language-tamper",
            "statusStatement": dossier.status_statement,
            "verifyOk": markdown.ok,
            "verifyCode": None if markdown.ok else markdown.code,
        }
    )
    assert len(actual) == len(expected["vectors"])
    for index, (left, right) in enumerate(zip(expected["vectors"], actual)):
        assert canonicalize(parse_json(json.dumps(left))) == canonicalize(
            parse_json(json.dumps(right))
        ), f"vector {index} {left['id']}"


def test_kite_v1_vectors_replay() -> None:
    parsed = parse_json(KITE_CASES.read_text(encoding="utf-8"))
    assert parsed.get("format") is not None and parsed.get("format").as_str() == "kite-replay-v1"
    cases = parsed.get("cases").as_array()
    assert cases is not None and len(cases) >= 8
    for case in cases:
        case_id = case.get("id").as_str()
        world = case.get("world")
        expected = case.get("expected")
        assert world is not None and expected is not None and case_id
        world_text = stringify(world)
        derived = derive_kite_world(world_text)
        assert derived.verdict == expected.get("verdict").as_str(), case_id
        assert derived.base_world == (
            expected.get("baseWorld").as_str() if expected.get("baseWorld") else None
        ), case_id
        assert derived.agrees is bool(expected.get("agrees").value), case_id
        assert derived.worlds_checked == expected.get("worldsChecked").as_int(), case_id
        root = expected.get("invarianceRoot")
        assert derived.invariance_root == (None if root is None or root.kind == "null" else root.as_str())
        assert derived.obligation_ids == _strings(expected, "obligationIds"), case_id
        assert derived.met == _strings(expected, "met"), case_id
        assert derived.unmet == _strings(expected, "unmet"), case_id
        assert derived.source_partitions == _strings(expected, "sourcePartitions"), case_id
        if derived.verdict == "BOUND_EXCEEDED":
            rejected = replay_kite_certificate(
                world_text, '{"format":"knolo-kite-certificate-1"}'
            )
            assert not rejected.ok, case_id
        else:
            certificate = certificate_json(derived)
            verified = replay_kite_certificate(world_text, certificate)
            assert verified.ok, f"{case_id} {verified.message}"
            if derived.verdict != "WARRANTED_IN_SCOPE":
                tampered = certificate.replace(
                    f'"verdict":"{derived.verdict}"',
                    '"verdict":"WARRANTED_IN_SCOPE"',
                    1,
                )
                rejected = replay_kite_certificate(world_text, tampered)
                assert not rejected.ok, case_id


def test_kite_public_worlds_match_expected_roots() -> None:
    """Replay the worlds behind conformance/kite/v1.

    Those worlds come from the TypeScript image search. The Rust snapshot
    fixtures are a different input and lock different invariance roots.
    """
    worlds = json.loads(KITE_PUBLIC_WORLDS.read_text(encoding="utf-8"))
    assert worlds["format"] == "kite-public-worlds-1"
    public_cases = json.loads(KITE_EXPECTED.read_text(encoding="utf-8"))["cases"]
    public = {item["id"]: item for item in public_cases}
    assert [item["id"] for item in worlds["cases"]] == [item["id"] for item in public_cases]
    for case in worlds["cases"]:
        case_id = case["id"]
        row = public[case_id]
        derived = derive_kite_world(json.dumps(case["world"]))
        assert derived.verdict == row["verdict"], case_id
        assert derived.unmet == row["unmet"], case_id
        assert derived.invariance_root == row["invarianceRoot"], case_id


def _base_kite_world() -> dict:
    worlds = json.loads(KITE_PUBLIC_WORLDS.read_text(encoding="utf-8"))
    for case in worlds["cases"]:
        world = case["world"]
        if world["completeness"]["declarations"]:
            return copy.deepcopy(world)
    raise AssertionError("expected at least one public KITE world with a completeness declaration")


def test_kite_rejects_unsigned_and_invalid_completeness_declarations() -> None:
    base = _base_kite_world()
    valid_derived = derive_kite_world(json.dumps(base))
    valid_cert = certificate_json(valid_derived)

    unsigned = copy.deepcopy(base)
    unsigned["completeness"]["declarations"][0]["signed"] = False
    with pytest.raises(ValueError, match="signed"):
        derive_kite_world(json.dumps(unsigned))
    replayed = replay_kite_certificate(json.dumps(unsigned), valid_cert)
    assert not replayed.ok
    assert replayed.code == "KITE_CERTIFICATE_MISMATCH"

    wrong_collection = copy.deepcopy(base)
    wrong_collection["completeness"]["declarations"][0]["collection"] = "wrong-collection"
    with pytest.raises(ValueError, match="collection"):
        derive_kite_world(json.dumps(wrong_collection))

    unknown_rule = copy.deepcopy(base)
    unknown_rule["completeness"]["declarations"][0]["id"] = "nonexistent-rule"
    with pytest.raises(ValueError, match="completeness rule"):
        derive_kite_world(json.dumps(unknown_rule))

    duplicate_decl = copy.deepcopy(base)
    duplicate_decl["completeness"]["declarations"].append(
        copy.deepcopy(duplicate_decl["completeness"]["declarations"][0])
    )
    with pytest.raises(ValueError, match="completeness rule once"):
        derive_kite_world(json.dumps(duplicate_decl))


def test_kite_rejects_invalid_changes_and_nested_formats() -> None:
    base = _base_kite_world()
    obligation_id = base["obligations"][0]["id"]

    bad_kind = copy.deepcopy(base)
    bad_kind["changes"] = [{"id": "chg-bad", "kind": "noop", "obligationId": obligation_id}]
    with pytest.raises(ValueError, match="change kind"):
        derive_kite_world(json.dumps(bad_kind))

    dup_change = copy.deepcopy(base)
    dup_change["changes"] = [
        {"id": "chg-1", "kind": "retract", "obligationId": obligation_id},
        {"id": "chg-1", "kind": "amend", "obligationId": obligation_id},
    ]
    with pytest.raises(ValueError, match="change id"):
        derive_kite_world(json.dumps(dup_change))

    unknown_obligation = copy.deepcopy(base)
    unknown_obligation["changes"] = [
        {"id": "chg-unknown", "kind": "retract", "obligationId": "no-such-obligation"}
    ]
    with pytest.raises(ValueError, match="obligation"):
        derive_kite_world(json.dumps(unknown_obligation))

    bad_rules_format = copy.deepcopy(base)
    bad_rules_format["rules"]["format"] = "knolo-kite-rules-999"
    with pytest.raises(ValueError, match="rules format"):
        derive_kite_world(json.dumps(bad_rules_format))

    bad_completeness_format = copy.deepcopy(base)
    bad_completeness_format["completeness"]["format"] = "knolo-kite-completeness-999"
    with pytest.raises(ValueError, match="completeness format"):
        derive_kite_world(json.dumps(bad_completeness_format))


def _strings(value, key: str) -> list[str]:
    array = value.get(key).as_array()
    return [item.as_str() for item in array]


def _tamper_kar_root(evaluation_json: str) -> str:
    value = parse_json(evaluation_json)
    root = value.get("certificate").get("roots").get("karRoot")
    text = root.as_str()
    assert text
    chars = list(text)
    chars[-1] = "1" if chars[-1] == "0" else "0"
    root.value = "".join(chars)
    return stringify(value)
def test_kar_closure_distinguishes_nul_delimited_node_ids() -> None:
    from knolo.kar_closure import close_frontiers
    from knolo.kar_model import (
        AnchorSupplied,
        Binding,
        Bounds,
        Graph,
        Plan,
        Relation,
        WitnessRecord,
    )

    colliding_anchor = "a\0b"
    graph = Graph(
        knowledge_root="sha256-" + "0" * 64,
        producer="test",
        nodes=[colliding_anchor, "a", "x\0y", "x"],
        relations=[
            Relation("r1", colliding_anchor, "requires", "a"),
            Relation("r2", colliding_anchor, "supports", "x\0y"),
            Relation("r3", colliding_anchor, "refutes", "x"),
        ],
        bindings=[
            Binding("b1", "a", "ev-1", ["req-1"]),
            Binding("b2", "x\0y", "ev-2", ["req-2"]),
            Binding("b3", "x", "ev-3", ["req-3"]),
        ],
    )
    plan = Plan(
        anchor=AnchorSupplied([WitnessRecord(colliding_anchor)]),
        frontier_map=[
            ("requires", "b\0"),
            ("supports", "z"),
            ("refutes", "y\0z"),
        ],
        depth=1,
        cardinality_bound=4,
        coverage_mode="requirements",
        requirements=[("F_S", ["req-1"])],
        floors=[("F_S", "1")],
        profile="minimum-cover",
        as_of="2026-06-01",
        min_authority=None,
        bounds=Bounds(16, 16, 16, 16, 16, 16, 32),
        lexical=None,
    )
    outcome = close_frontiers(graph, plan, [colliding_anchor])
    assert outcome is not None
    assert sorted(a.evidence_id for a in outcome.admissions) == ["ev-1", "ev-2", "ev-3"]
    assert sorted(w.evidence_id for w in outcome.witnesses) == ["ev-1", "ev-2", "ev-3"]


def test_kar_closure_distinguishes_nul_delimited_witness_keys() -> None:
    from knolo.kar_closure import close_frontiers
    from knolo.kar_model import (
        AnchorSupplied,
        Binding,
        Bounds,
        Graph,
        Plan,
        Relation,
        WitnessRecord,
    )

    graph = Graph(
        knowledge_root="sha256-" + "0" * 64,
        producer="test",
        nodes=["root", "n1", "n2"],
        relations=[
            Relation("r1", "root", "rel1", "n1"),
            Relation("r2", "root", "rel2", "n2"),
        ],
        bindings=[
            Binding("b1", "n1", "b", ["req-1"]),
            Binding("b2", "n2", "a\0b", ["req-2"]),
        ],
    )
    plan = Plan(
        anchor=AnchorSupplied([WitnessRecord("root")]),
        frontier_map=[
            ("rel1", "F\0a"),
            ("rel2", "F"),
        ],
        depth=1,
        cardinality_bound=4,
        coverage_mode="requirements",
        requirements=[("F_S", ["req-1"])],
        floors=[("F_S", "1")],
        profile="minimum-cover",
        as_of="2026-06-01",
        min_authority=None,
        bounds=Bounds(16, 16, 16, 16, 16, 16, 32),
        lexical=None,
    )
    outcome = close_frontiers(graph, plan, ["root"])
    assert outcome is not None
    pairs = sorted((w.frontier, w.evidence_id) for w in outcome.witnesses)
    assert pairs == [("F", "a\0b"), ("F\0a", "b")]
