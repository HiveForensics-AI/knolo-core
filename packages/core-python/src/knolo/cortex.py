"""Verify Cortex answers against a V5 Knowledge Image.

A verified trace means that its evidence comes from the image and that the
answer was not changed. It does not mean that the answer is true.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from .errors import InvalidKnowledgeImageError, KarRunError
from .jsoncanon import utf16_units
from .kar_session import _evaluation_from, _open_session, _Session
from .models import KnowledgeImageV5, KnowledgeObjectV5
from .v5 import _query_eql, mount_knowledge_image_v5

_FORMAT = "knolo-cortex-trace-1"
_MAX_DEPTH = 64
_MAX_NODES = 100_000
_MAX_QUESTION_CHARS = 4000
_MAX_EXCERPT_CHARS = 500
_MAX_ANSWER_CHARS = 8000
_POLICY_CAPS = {"maxRounds": 8, "maxCandidatesPerRound": 200, "maxEvidenceInAnswer": 32}
_POLICY_FLAGS = ("requireCitations", "allowSemanticRerank", "allowAbstain")
_STATUSES = ("ANSWERED", "PARTIAL", "INSUFFICIENT_EVIDENCE")
_RECEIPT_ROOTS = {
    "v4-receipt": ("replayHash", "packDigest"),
    "v5-result": ("planRoot", "resultRoot", "stateRoot"),
    "host-retriever": ("retrieverRoot",),
}
# What \s matches in JavaScript.
_SPACES = re.compile("[\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")
_SURROGATE = re.compile("[\ud800-\udfff]")


@dataclass(frozen=True)
class CortexVerification:
    """`code` and `message` name the first failure, with the codes of `docs/cortex/errors.md`."""

    ok: bool
    code: str | None = None
    message: str | None = None
    trace_root: str | None = None
    answer_root: str | None = None
    evidence_root: str | None = None


class _Refused(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def verify_cortex_answer(
    image: KnowledgeImageV5 | str | os.PathLike[str] | bytes | bytearray | memoryview,
    trace: str | bytes | dict[str, Any],
    question: str,
    *,
    graph: str | bytes | dict[str, Any] | None = None,
) -> CortexVerification:
    """Replay a `knolo-cortex-trace-1` trace against the V5 image it was made from.

    `trace` and `graph` are JSON text or the parsed value. The graph is needed
    when the run had one. The checks and their order are those of
    `verifyCortexAnswer` in `@knolo/core/cortex`.
    """
    try:
        body = _parse_trace(trace)
        roots = _check_trace(body)
        if not isinstance(question, str) or _SPACES.sub(" ", question).strip(" ") != body["question"]:
            raise _Refused("CORTEX_ROOT_MISMATCH", "Question does not match the trace.")
        if body["image"]["kind"] == "v4-pack":
            raise _Refused("CORTEX_IMAGE_INVALID", "The trace is from a V4 pack. Python verifies traces of V5 images.")
        mounted = image if isinstance(image, KnowledgeImageV5) else mount_knowledge_image_v5(image)
        _replay(mounted, body, graph)
    except _Refused as error:
        return CortexVerification(False, error.code, str(error))
    except InvalidKnowledgeImageError as error:
        return CortexVerification(False, "CORTEX_IMAGE_INVALID", str(error))
    except (ValueError, OverflowError, RecursionError) as error:
        return CortexVerification(False, "CORTEX_TRACE_INVALID", str(error))
    return CortexVerification(True, None, None, roots["traceRoot"], roots["answerRoot"], roots["evidenceRoot"])


def _parse_trace(trace: str | bytes | dict[str, Any]) -> dict[str, Any]:
    body = json.loads(trace) if isinstance(trace, (str, bytes)) else trace
    _check_json(body, 0, [_MAX_NODES])
    _require(isinstance(body, dict), "CORTEX_TRACE_INVALID", "Cortex trace must be an object.")
    return body


def _check_json(value: Any, depth: int, budget: list[int]) -> None:
    budget[0] -= 1
    if budget[0] < 0:
        raise ValueError("Input exceeds maximum snapshot node budget.")
    if value is None or isinstance(value, (str, bool)):
        return
    if isinstance(value, (int, float)):
        if not math.isfinite(value) or (value == 0 and math.copysign(1, value) < 0):
            raise ValueError("Non-canonical numbers are not JSON values.")
        return
    if depth > _MAX_DEPTH:
        raise ValueError("Input nesting exceeds maximum depth.")
    if isinstance(value, dict):
        if not all(isinstance(key, str) for key in value):
            raise ValueError("JSON object keys must be strings.")
        value = value.values()
    elif not isinstance(value, list):
        raise ValueError(f"Unsupported non-JSON value ({type(value).__name__}).")
    for item in value:
        _check_json(item, depth + 1, budget)


def _check_trace(trace: dict[str, Any]) -> dict[str, str]:
    """Check shape, policy caps and roots. Return the roots."""
    invalid = "CORTEX_TRACE_INVALID"
    _require(trace.get("format") == _FORMAT, invalid, "Unsupported cortex trace format.")
    question = trace.get("question")
    _require(
        isinstance(question, str) and 0 < _length(question) <= _MAX_QUESTION_CHARS,
        invalid,
        "Trace question is missing or too long.",
    )
    _require(
        trace.get("questionDigest") == _digest(question),
        "CORTEX_ROOT_MISMATCH",
        "questionDigest does not match the question.",
    )
    _check_image(trace.get("image"))
    policy = trace.get("policy")
    _check_policy(policy)
    rounds = trace.get("rounds")
    _check_rounds(rounds, policy)
    evidence = trace.get("selectedEvidence")
    _check_evidence(evidence, policy)
    selected = {item for entry in rounds for item in entry["selectedIds"]}
    for item in evidence:
        _require(
            item["id"] in selected,
            "CORTEX_EVIDENCE_UNBOUND",
            f"Evidence {item['id']} was not selected by a round.",
        )
    _check_answer(trace.get("answer"), evidence, policy)
    kar = trace.get("karEvaluations", [])
    _require(isinstance(kar, list), invalid, "karEvaluations must be an array.")
    for ref in kar:
        complete = _has_strings(ref, "proposition", "status", "karRoot", "evidenceSetRoot", "planDigest")
        _require(complete, invalid, "A KAR reference is incomplete.")
    receipt = trace.get("receipt")
    receipt = receipt if isinstance(receipt, dict) else {}
    if "createdAt" in receipt:
        created_at = receipt["createdAt"]
        valid = isinstance(created_at, str) and 0 < _length(created_at) <= 64
        _require(valid, invalid, "createdAt must be a short string.")
    roots = _roots_of(trace)
    _require(
        _pick(receipt, *roots) == roots,
        "CORTEX_ROOT_MISMATCH",
        "Trace roots do not match the trace body.",
    )
    return roots


def _roots_of(trace: dict[str, Any]) -> dict[str, str]:
    answer, evidence = trace["answer"], trace["selectedEvidence"]
    evidence_root = _digest(
        [
            {"source": item.get("source", ""), **_pick(item, "id", "score", "excerpt", "sourceDigest")}
            for item in evidence
        ]
    )
    answer_root = _digest(
        {
            **_pick(answer, "status", "text"),
            "claims": [_pick(item, "text", "evidenceIds") for item in answer["claims"]],
            "citations": [_pick(item, "evidenceId", "excerpt") for item in answer["citations"]],
            "gaps": [_pick(item, "subquestion", "reason") for item in answer["gaps"]],
        }
    )
    body = {
        **_pick(trace, "format", "questionDigest", "rounds"),
        "image": _identity(trace["image"]),
        "policy": _pick(trace["policy"], *_POLICY_CAPS, *_POLICY_FLAGS),
        "selectedIds": [item["id"] for item in evidence],
        "karEvaluations": trace.get("karEvaluations", []),
        "answerRoot": answer_root,
        "evidenceRoot": evidence_root,
    }
    if "karPlan" in trace:
        body["karPlan"] = trace["karPlan"]
    return {"traceRoot": _digest(body), "answerRoot": answer_root, "evidenceRoot": evidence_root}


def _identity(image: dict[str, Any]) -> dict[str, Any]:
    return {key: image[key] for key in ("kind", "stateRoot", "commitDigest", "knowledgeRoot") if key in image}


def _check_image(image: Any) -> None:
    known = _has_strings(image, "kind", "stateRoot") and image["kind"] in ("v4-pack", "v5-image")
    _require(
        known and image["stateRoot"].startswith("sha256-"),
        "CORTEX_TRACE_INVALID",
        "Trace image identity is invalid.",
    )
    for field in ("commitDigest", "knowledgeRoot"):
        valid = field not in image or isinstance(image[field], str)
        _require(valid, "CORTEX_TRACE_INVALID", f"{field} is invalid.")


def _check_policy(policy: Any) -> None:
    _require(isinstance(policy, dict), "CORTEX_TRACE_INVALID", "Trace policy is missing.")
    for field in (*_POLICY_CAPS, *_POLICY_FLAGS):
        _require(field in policy, "CORTEX_TRACE_INVALID", f"Policy field {field} is missing.")
    for field, cap in _POLICY_CAPS.items():
        value = policy[field]
        _require(
            _is_number(value) and value == int(value) and 1 <= value <= cap,
            "CORTEX_TRACE_INVALID",
            f"Trace policy {field} is outside the hard cap.",
        )
    _require(
        all(isinstance(policy[field], bool) for field in _POLICY_FLAGS),
        "CORTEX_TRACE_INVALID",
        "Trace policy booleans are invalid.",
    )


def _check_rounds(rounds: Any, policy: dict[str, Any]) -> None:
    invalid = "CORTEX_TRACE_INVALID"
    _require(
        isinstance(rounds, list) and 1 <= len(rounds) <= policy["maxRounds"],
        invalid,
        "Trace rounds are missing or over the policy cap.",
    )
    for number, entry in enumerate(rounds, 1):
        numbered = isinstance(entry, dict) and _is_number(entry.get("round")) and entry["round"] == number
        _require(numbered, invalid, "Round numbers must start at 1.")
        _require(
            _has_strings(entry, "query", "normalizedQuery", "reason"),
            invalid,
            "Round query fields are invalid.",
        )
        hits = entry.get("lexicalHitIds")
        _require(
            isinstance(hits, list) and len(hits) <= policy["maxCandidatesPerRound"],
            invalid,
            "Round hits exceed the candidate cap.",
        )
        hits = [item for item in hits if isinstance(item, str)]
        _require(len(set(hits)) == len(hits), invalid, "Round hits must be unique.")
        selected = entry.get("selectedIds")
        _require(
            _is_string_list(selected) and set(selected) <= set(hits),
            "CORTEX_EVIDENCE_UNBOUND",
            "A selected id is not in that round.",
        )
        rejected = entry.get("rejected")
        _require(
            isinstance(rejected, list)
            and all(_has_strings(item, "id", "reason") and item["id"] in hits for item in rejected),
            invalid,
            "Rejected evidence is invalid.",
        )
        _check_receipt(entry.get("queryReceipt"), entry["normalizedQuery"])


def _check_receipt(receipt: Any, normalized_query: str) -> None:
    mismatch = "CORTEX_RECEIPT_MISMATCH"
    _require(
        isinstance(receipt, dict) and receipt.get("normalizedQuery") == normalized_query,
        mismatch,
        "Round receipt does not match the normalized query.",
    )
    known = _has_strings(receipt, "kind") and receipt["kind"] in _RECEIPT_ROOTS
    _require(known, mismatch, "Unknown retrieval receipt kind.")
    _require(
        _has_strings(receipt, *_RECEIPT_ROOTS[receipt["kind"]]),
        mismatch,
        "Retrieval receipt is incomplete.",
    )


def _check_evidence(evidence: Any, policy: dict[str, Any]) -> None:
    invalid = "CORTEX_TRACE_INVALID"
    _require(
        isinstance(evidence, list) and len(evidence) <= policy["maxEvidenceInAnswer"],
        invalid,
        "Selected evidence exceeds the answer cap.",
    )
    ids: set[str] = set()
    for item in evidence:
        complete = _has_strings(item, "id", "excerpt", "sourceDigest") and _is_number(item.get("score"))
        _require(complete, invalid, "Selected evidence is incomplete.")
        _require(item["id"] not in ids, invalid, "Selected evidence ids must be unique.")
        _require(isinstance(item.get("source", ""), str), invalid, "Evidence source must be a string.")
        short = _length(item["excerpt"]) <= _MAX_EXCERPT_CHARS
        _require(short, invalid, "Evidence excerpt exceeds 500 characters.")
        ids.add(item["id"])


def _check_answer(answer: Any, evidence: list[dict[str, Any]], policy: dict[str, Any]) -> None:
    invalid = "CORTEX_TRACE_INVALID"
    known = _has_strings(answer, "status", "text") and answer["status"] in _STATUSES
    _require(known, invalid, "Answer status or text is invalid.")
    short = _length(answer["text"]) <= _MAX_ANSWER_CHARS
    _require(short, invalid, "Answer text exceeds 8000 characters.")
    claims, citations, gaps = (answer.get(key) for key in ("claims", "citations", "gaps"))
    _require(
        all(isinstance(items, list) for items in (claims, citations, gaps)),
        invalid,
        "Answer claims, citations, or gaps are missing.",
    )
    excerpts = {item["id"]: item["excerpt"] for item in evidence}
    for claim in claims:
        cited = _has_strings(claim, "text") and _is_string_list(claim.get("evidenceIds"))
        _require(
            cited and set(claim["evidenceIds"]) <= excerpts.keys(),
            "CORTEX_EVIDENCE_UNBOUND",
            "A claim cites evidence that was not selected.",
        )
    for citation in citations:
        cited = _has_strings(citation, "evidenceId", "excerpt")
        _require(
            cited and excerpts.get(citation["evidenceId"]) == citation["excerpt"],
            "CORTEX_EVIDENCE_UNBOUND",
            "A citation does not match selected evidence.",
        )
    for gap in gaps:
        _require(_has_strings(gap, "subquestion", "reason"), invalid, "A gap is incomplete.")
    _require(
        bool(citations) or not policy["requireCitations"] or not (answer["text"] or claims),
        invalid,
        "Citations are required for this answer.",
    )


def _replay(image: KnowledgeImageV5, trace: dict[str, Any], graph: str | bytes | dict[str, Any] | None) -> None:
    kar = _open_kar(image, trace, graph)
    expected = {"kind": "v5-image", "stateRoot": image.state_root, "commitDigest": image.commit_digest}
    if kar is not None:
        expected["knowledgeRoot"] = kar.prepared.knowledge_root
    _require(
        _identity(trace["image"]) == expected,
        "CORTEX_IMAGE_INVALID",
        "Mounted image identity does not match the trace.",
    )
    refs = trace.get("karEvaluations", [])
    _require(kar is not None or not refs, "CORTEX_KAR_UNBOUND", "KAR references require the graph.")

    objects = {obj.id: obj for obj in image.objects}
    selected: dict[str, dict[str, Any]] = {}
    for entry in trace["rounds"]:
        query = entry["query"]
        normalized_query = _normalize_query(query)
        _require(bool(normalized_query), "CORTEX_POLICY_INVALID", "Retrieval query is empty.")
        escaped = query.replace("\\", "\\\\").replace('"', '\\"')
        limit = int(trace["policy"]["maxCandidatesPerRound"])
        result = _query_eql(image, f'FROM chunk SEARCH "{escaped}" LIMIT {limit}')
        ids = [hit.object_id for hit in result.hits]
        receipt = {
            "kind": "v5-result",
            "planRoot": result.plan_root,
            "resultRoot": result.result_root,
            "stateRoot": result.state_root,
            "normalizedQuery": normalized_query,
        }
        _require(
            ids == entry["lexicalHitIds"] and _pick(entry["queryReceipt"], *receipt) == receipt,
            "CORTEX_RECEIPT_MISMATCH",
            f"Retrieval round {entry['round']} does not replay.",
        )
        for item in entry["selectedIds"]:
            selected.setdefault(item, _evidence_of(objects[item], len(ids) - ids.index(item)))
    for item in trace["selectedEvidence"]:
        actual = selected[item["id"]]
        _require(
            all(item.get(key, "") == actual[key] for key in ("sourceDigest", "excerpt", "source")),
            "CORTEX_EVIDENCE_UNBOUND",
            f"Evidence {item['id']} does not match the replayed hit.",
        )
        _require(
            item["score"] == actual["score"],
            "CORTEX_EVIDENCE_UNBOUND",
            f"Evidence {item['id']} score does not match retrieval.",
        )
    for ref in refs:
        _check_kar(kar, trace, ref)


def _evidence_of(obj: KnowledgeObjectV5, score: int) -> dict[str, Any]:
    text = obj.bytes.decode("utf-8", errors="replace").removeprefix("\ufeff")
    # Characters are UTF-16 units. A surrogate pair at the cut is left out.
    units = text[:_MAX_EXCERPT_CHARS].encode("utf-16-le")[: _MAX_EXCERPT_CHARS * 2]
    source = obj.meta.get("source")
    return {
        "sourceDigest": f"sha256-{hashlib.sha256(obj.bytes).hexdigest()}",
        "excerpt": units.decode("utf-16-le", errors="ignore"),
        "source": source if isinstance(source, str) else "",
        "score": score,
    }


def _open_kar(
    image: KnowledgeImageV5, trace: dict[str, Any], graph: str | bytes | dict[str, Any] | None
) -> _Session | None:
    plan = trace.get("karPlan", {})
    _require(isinstance(plan, dict), "CORTEX_KAR_UNBOUND", "KAR plan must be a JSON object.")
    if graph is None:
        return None
    try:
        if isinstance(graph, dict):
            graph = json.dumps(graph, ensure_ascii=False)
        elif isinstance(graph, bytes):
            graph = graph.decode("utf-8")
        return _open_session(image.bytes, graph, _canonical(plan))
    except (KarRunError, TypeError, ValueError) as error:
        raise _Refused("CORTEX_KAR_UNBOUND", str(error)) from error


def _check_kar(kar: _Session, trace: dict[str, Any], ref: dict[str, Any]) -> None:
    _require("karPlan" in trace, "CORTEX_KAR_UNBOUND", "prove_or_abstain requires a bound graph and a plan.")
    evaluation = _evaluation_from(kar, ref["proposition"])
    roots = json.loads(evaluation.json)["certificate"]["roots"]
    actual = {
        "status": evaluation.status,
        "karRoot": evaluation.kar_root,
        "evidenceSetRoot": roots["evidenceSetRoot"],
        "planDigest": roots["planRoot"],
    }
    _require(
        _pick(ref, *actual) == actual and ref["planDigest"] == _digest(trace["karPlan"]),
        "CORTEX_KAR_UNBOUND",
        "KAR reference does not match a fresh evaluation.",
    )


def _normalize_query(query: str) -> str:
    text = "".join(char for char in unicodedata.normalize("NFKD", query) if unicodedata.category(char)[0] != "M")
    kept = (char if char == "-" or unicodedata.category(char)[0] in "LN" else " " for char in text.lower())
    return " ".join("".join(kept).split())


def _require(condition: bool, code: str, message: str) -> None:
    if not condition:
        raise _Refused(code, message)


def _pick(value: dict[str, Any], *keys: str) -> dict[str, Any]:
    return {key: value.get(key) for key in keys}


def _has_strings(value: Any, *keys: str) -> bool:
    return isinstance(value, dict) and all(isinstance(value.get(key), str) for key in keys)


def _is_string_list(value: Any) -> bool:
    return isinstance(value, list) and all(isinstance(item, str) for item in value)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _length(text: str) -> int:
    """Length in UTF-16 units, as in JavaScript."""
    return len(text) + sum(char > "\uffff" for char in text)


def _digest(value: Any) -> str:
    return f"sha256-{hashlib.sha256(_canonical(value).encode('utf-8')).hexdigest()}"


def _canonical(value: Any) -> str:
    """The canonical JSON of `jsoncanon`, for plain values and with every number and string JavaScript can write."""
    if isinstance(value, str):
        text = json.dumps(value, ensure_ascii=False)
        return _SURROGATE.sub(lambda match: f"\\u{ord(match[0]):04x}", text)
    if isinstance(value, dict):
        members = sorted(value.items(), key=lambda item: utf16_units(item[0]))
        return "{" + ",".join(f"{_canonical(key)}:{_canonical(item)}" for key, item in members) + "}"
    if isinstance(value, list):
        return "[" + ",".join(map(_canonical, value)) + "]"
    if value is None or isinstance(value, bool):
        return json.dumps(value)
    number = float(value)
    if number == 0 or 1e-6 <= abs(number) < 1e21:
        return format(Decimal(repr(number)), "f").removesuffix(".0")
    return repr(number).replace("e-0", "e-")
