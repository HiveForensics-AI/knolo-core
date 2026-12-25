"""Cortex traces from `@knolo/core/cortex`, verified in Python."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from knolo import mount_knowledge_image_v5, verify_cortex_answer
from knolo.cortex import _canonical, _evidence_of, _normalize_query, _roots_of
from knolo.models import KnowledgeObjectV5

ROOT = Path(__file__).resolve().parents[3]
VECTORS = ROOT / "conformance" / "cortex" / "v1"
TRACE = (VECTORS / "trace-v5-kar.json").read_text(encoding="utf-8")
IMAGE = (ROOT / "examples" / "kar" / "knowledge.knolo").read_bytes()
GRAPH = (ROOT / "examples" / "kar" / "knowledge.kar.json").read_text(encoding="utf-8")
QUESTION = json.loads(TRACE)["question"]


def code_of(trace: object, *, question: str = QUESTION, graph: object = GRAPH) -> str | None:
    result = verify_cortex_answer(IMAGE, trace, question, graph=graph)
    assert result.ok is (result.code is None)
    return result.code


def test_a_trace_from_typescript_verifies():
    receipt = json.loads(TRACE)["receipt"]
    result = verify_cortex_answer(mount_knowledge_image_v5(IMAGE), TRACE, f"  {QUESTION}\n", graph=GRAPH)
    assert result.ok
    assert (result.trace_root, result.answer_root, result.evidence_root) == (
        receipt["traceRoot"],
        receipt["answerRoot"],
        receipt["evidenceRoot"],
    )
    assert code_of(json.loads(TRACE), graph=json.loads(GRAPH)) is None
    assert code_of(TRACE.encode(), graph=GRAPH.encode()) is None


@pytest.mark.parametrize(
    ("path", "value"),
    [
        ("answer.text", "Yes, at any time."),
        ("answer.citations.0.excerpt", "may cancel"),
        ("selectedEvidence.0.source", "contracts/other"),
        ("rounds.0.reason", "other"),
        ("karEvaluations.0.status", "UNSATISFIED_EVIDENCE_REQUIREMENTS"),
        ("receipt.traceRoot", "sha256-" + "0" * 64),
    ],
)
def test_a_changed_trace_is_refused(path: str, value: str):
    trace = changed(path, value)
    assert code_of(trace) in ("CORTEX_ROOT_MISMATCH", "CORTEX_EVIDENCE_UNBOUND")


@pytest.mark.parametrize(
    ("path", "value", "code"),
    [
        ("rounds.0.query", "contract", "CORTEX_RECEIPT_MISMATCH"),
        ("rounds.0.query", "?!", "CORTEX_POLICY_INVALID"),
        ("rounds.0.query", "cut \ud83d", "CORTEX_TRACE_INVALID"),
        ("rounds.1.queryReceipt.resultRoot", "sha256-" + "0" * 64, "CORTEX_RECEIPT_MISMATCH"),
        ("rounds.1.queryReceipt.kind", "other", "CORTEX_RECEIPT_MISMATCH"),
        ("policy.maxCandidatesPerRound", 2, "CORTEX_RECEIPT_MISMATCH"),
        ("policy.maxCandidatesPerRound", 201, "CORTEX_TRACE_INVALID"),
        ("policy.maxRounds", True, "CORTEX_TRACE_INVALID"),
        ("policy.maxRounds", 1, "CORTEX_TRACE_INVALID"),
        ("selectedEvidence.0.source", "contracts/other", "CORTEX_EVIDENCE_UNBOUND"),
        ("selectedEvidence.0.sourceDigest", "sha256-" + "0" * 64, "CORTEX_EVIDENCE_UNBOUND"),
        ("selectedEvidence.0.score", 1.5, "CORTEX_EVIDENCE_UNBOUND"),
        ("answer.citations", [], "CORTEX_TRACE_INVALID"),
        ("image.commitDigest", "sha256-" + "0" * 64, "CORTEX_IMAGE_INVALID"),
        ("image.knowledgeRoot", None, "CORTEX_TRACE_INVALID"),
        ("image.kind", "v4-pack", "CORTEX_IMAGE_INVALID"),
        ("karEvaluations.0.status", "UNSATISFIED_EVIDENCE_REQUIREMENTS", "CORTEX_KAR_UNBOUND"),
        ("karEvaluations.0.proposition", "Can a guest cancel?", "CORTEX_KAR_UNBOUND"),
        ("karPlan.depth", 0, "CORTEX_KAR_UNBOUND"),
    ],
)
def test_a_trace_sealed_again_after_a_change_is_refused(path: str, value: object, code: str):
    trace = changed(path, value)
    trace["receipt"].update(_roots_of(trace))
    assert code_of(trace) == code


def test_the_question_graph_and_image_must_be_those_of_the_run():
    assert code_of(TRACE, question="Can a guest cancel?") == "CORTEX_ROOT_MISMATCH"
    assert code_of(TRACE, graph=None) == "CORTEX_IMAGE_INVALID"
    assert code_of(TRACE, graph="{}") == "CORTEX_KAR_UNBOUND"
    assert code_of(TRACE, graph={"version": object()}) == "CORTEX_KAR_UNBOUND"
    other = (ROOT / "examples" / "kar-v6" / "contracts" / "knowledge.knolo").read_bytes()
    assert verify_cortex_answer(other, TRACE, QUESTION).code == "CORTEX_IMAGE_INVALID"
    assert verify_cortex_answer(IMAGE[:-1], TRACE, QUESTION).code == "CORTEX_IMAGE_INVALID"

    older = json.loads((VECTORS / "trace-core-6.2.6.json").read_text(encoding="utf-8"))["trace"]
    result = verify_cortex_answer(IMAGE, older, older["question"])
    assert (result.code, "V4 pack" in result.message) == ("CORTEX_IMAGE_INVALID", True)


@pytest.mark.parametrize("trace", ["", "[]", "null", '{"format": "other"}', "[" * 5000, '{"a": 1e999}', {"a": b"x"}])
def test_input_that_is_not_a_trace_is_refused(trace: object):
    assert code_of(trace) == "CORTEX_TRACE_INVALID"


def test_canonical_json_is_that_of_typescript():
    # From JSON.stringify in Node.js, with the keys in UTF-16 order.
    value = {"\uffff": 1, "\U0001f600": [1.0, 0.5, 1e21, 1e-7, 0.000001, 12345678901234567890], "a": None}
    numbers = "[1,0.5,1e+21,1e-7,0.000001,12345678901234567000]"
    assert _canonical(value) == '{"a":null,"\U0001f600":' + numbers + ',"\uffff":1}'
    assert _canonical('\ud83d"\\/\u2028\x01\x7f') == '"\\ud83d\\"\\\\/\u2028\\u0001\x7f"'


def test_queries_and_excerpts_are_those_of_typescript():
    assert _normalize_query(" Crème\u00a0BRÛLÉE — “ﬁne-tuned” (№ ２) ") == "creme brulee fine-tuned no 2"
    text = "\ufeff" + "x" * 499 + "\U0001f600 and more"
    evidence = _evidence_of(KnowledgeObjectV5("id", "chunk", text.encode(), {}), 1)
    assert evidence["excerpt"] == "x" * 499


def changed(path: str, value: object) -> dict:
    trace = json.loads(TRACE)
    *parents, last = path.split(".")
    target = trace
    for key in parents:
        target = target[int(key)] if isinstance(target, list) else target[key]
    target[last] = value
    return trace
