"""Opening a KAR session stays linear in the size of the committed evidence graph."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

import knolo
from knolo import evaluate_kar_v5, verify_kar_v5

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"
SRC = Path(knolo.__file__).resolve().parents[1]


def _digest(label: str) -> str:
    return "sha256-" + hashlib.sha256(label.encode()).hexdigest()


def _support_case() -> dict:
    cases = json.loads(KAR_CASES.read_text(encoding="utf-8"))["cases"]
    return next(item for item in cases if item["id"] == "support")


def _with_filler(case: dict, count: int) -> dict:
    """Add `count` nodes, relations, and bindings that the plan never reaches."""
    sidecar = json.loads(json.dumps(case["sidecar"]))
    graph = sidecar["graph"]
    evidence_id = graph["bindings"][0]["evidenceId"]
    filler = [_digest(f"node-{index}") for index in range(count)]
    graph["nodes"] += [{"id": node} for node in filler]
    graph["relations"] += [
        {"id": _digest(f"relation-{index}"), "from": node, "relation": "mentions", "to": filler[index - 1]}
        for index, node in enumerate(filler)
    ]
    graph["bindings"] += [
        {"id": _digest(f"binding-{index}"), "nodeId": node, "evidenceId": evidence_id, "requirements": []}
        for index, node in enumerate(filler)
    ]
    return sidecar


def test_filler_graph_still_evaluates_and_verifies() -> None:
    case = _support_case()
    image = bytes.fromhex(case["imageHex"])
    plan_value = json.loads(json.dumps(case["plan"]))
    # Room for the filler bindings, so the closure bound does not stop the run.
    plan_value["bounds"]["maxEvidenceBindings"] = 5000
    plan = json.dumps(plan_value)
    base = evaluate_kar_v5(image, json.dumps(case["sidecar"]), case["proposition"], plan)
    sidecar = json.dumps(_with_filler(case, 2000))
    evaluation = evaluate_kar_v5(image, sidecar, case["proposition"], plan)
    assert evaluation.status == base.status == "SATISFIED"
    assert evaluation.frontiers == base.frontiers
    assert evaluation.selected_len == base.selected_len
    assert evaluation.knowledge_root == base.knowledge_root
    assert evaluation.semantic_root != base.semantic_root
    assert verify_kar_v5(image, sidecar, case["proposition"], plan, evaluation.json).ok


def test_preparing_and_indexing_a_large_graph_is_linear(tmp_path: Path) -> None:
    # 40,000 nodes, relations, and bindings. List scans made this O(n^2):
    # minutes of CPU before the sidecar was even bound to the image.
    sidecar = tmp_path / "sidecar.json"
    sidecar.write_text(json.dumps(_with_filler(_support_case(), 40_000)), encoding="utf-8")
    script = textwrap.dedent(
        """
        import sys
        from pathlib import Path
        from knolo.jsoncanon import parse_json
        from knolo.kar_model import build_indexes, prepare_graph

        value = parse_json(Path(sys.argv[1]).read_text(encoding="utf-8")).get("graph")
        graph = prepare_graph(value)
        assert graph is not None and len(graph.nodes) == 40_002
        indexes = build_indexes(graph)
        assert len(indexes.relations_by_from) == 40_001
        """
    )
    try:
        subprocess.run(
            [sys.executable, "-c", script, str(sidecar)],
            check=True,
            cwd=tmp_path,
            env={**os.environ, "PYTHONPATH": str(SRC)},
            timeout=30,
        )
    except subprocess.TimeoutExpired as error:
        raise AssertionError("preparing a 40,000-node evidence graph took over 30s") from error
