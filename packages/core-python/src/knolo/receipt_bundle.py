"""Offline verification of portable Knolo receipt bundles (knolo-receipt-bundle-v1).

This module mirrors `verifyKnoloReceiptBundleV1` from `@knolo/core` so a
Python process can check a bundle that `knolo receipt export` wrote, without
Node.js. A query bundle is replayed against the pinned V5 image: the query
result roots, the policy decision, the returned evidence ranges, and the
record digest. An evidence bundle checks the record digest and the image pins;
it does not replay the tool.

A receipt is an integrity check. It does not mean a claim is proven.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
from dataclasses import dataclass
from typing import Any

from .errors import KnoloError
from .v5 import (
    _cbor_encode,
    _compare_utf8,
    _digest_domain,
    mount_knowledge_image_v5,
    verify_knowledge_image_v5,
)

KNOLO_RECEIPT_BUNDLE_VERSION = "knolo-receipt-bundle-v1"
OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION = "openclaw-knolo-query-v1"
KNOLO_MCP_EVIDENCE_RECEIPT_VERSION = "knolo-mcp-evidence-receipt-v1"
KNOLO_VERIFIED_ANSWER_VERSION = "knolo-verified-answer-v1"

_QUERY_DIGEST_DOMAIN = "openclaw-query-receipt"
_HEX_64 = re.compile(r"[a-f0-9]{64}")
_STATE_ROOT = re.compile(r"sha256-[a-f0-9]{64}")
_QUERY_ID = re.compile(r"qr_[a-f0-9]{24}")
_EVIDENCE_ID = re.compile(r"er_[a-f0-9]{24}")
_PACK_REF = re.compile(r"[a-z0-9-]+/[a-z0-9-]+@[^@\s]+")
_MATCHES = {"all", "any", "partial", "none"}
_EVIDENCE_TOOLS = {
    "knolo_kar_evaluate",
    "knolo_kar_verify",
    "knolo_cortex_verify",
    "knolo_kite_evaluate",
    "knolo_kite_verify",
}
_QUERY_FIELDS = (
    "version", "receiptId", "recordDigest", "createdAt", "imageId", "byteSha256",
    "stateRoot", "caller", "query", "match", "hitCount", "durationMs",
    "queryResult", "authorization", "returned",
)
_EVIDENCE_FIELDS = (
    "version", "receiptId", "recordDigest", "createdAt", "imageId", "byteSha256",
    "stateRoot", "caller", "tool", "graphSha256", "outcome",
)
_MAX_SAFE_INTEGER = 2**53 - 1
_MAX_BUNDLE_DEPTH = 64
_MAX_RAW_BUNDLE_BYTES = 16 * 1024 * 1024

# JavaScript \s: WhiteSpace plus LineTerminator.
_JS_SPACE = (
    "\t\n\x0b\x0c\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005"
    "\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)
_JS_SPACE_RUN = re.compile("[" + _JS_SPACE + "]+")
_JS_SPACE_SET = frozenset(_JS_SPACE)


class ReceiptBundleError(KnoloError, ValueError):
    """Raised when a receipt bundle fails verification. The message matches @knolo/core."""


@dataclass(frozen=True, slots=True)
class ReceiptBundleReportV1:
    """The report `verifyKnoloReceiptBundleV1` returns on success."""

    type: str
    receipt_id: str
    byte_sha256: str
    state_root: str
    principal: str
    redacted_caller: bool
    integrity: str
    decision: str | None = None
    tool: str | None = None
    tool_replayed: bool | None = None
    ok: bool = True
    version: str = KNOLO_RECEIPT_BUNDLE_VERSION

    def to_dict(self) -> dict[str, Any]:
        report: dict[str, Any] = {
            "ok": True,
            "version": self.version,
            "type": self.type,
            "receiptId": self.receipt_id,
            "byteSha256": self.byte_sha256,
            "stateRoot": self.state_root,
            "principal": self.principal,
            "redactedCaller": self.redacted_caller,
            "integrity": self.integrity,
        }
        if self.decision is not None:
            report["decision"] = self.decision
        if self.tool is not None:
            report["tool"] = self.tool
        if self.tool_replayed is not None:
            report["toolReplayed"] = self.tool_replayed
        return report


@dataclass(frozen=True, slots=True)
class ReceiptBundleCitation:
    """A verified report plus the `knolo-verified-answer-v1` object for the bundle bytes."""

    report: ReceiptBundleReportV1
    answer: dict[str, Any]


def _fail(message: str) -> "ReceiptBundleError":
    return ReceiptBundleError(message)


# --- JavaScript-compatible text helpers -------------------------------------


def _js_lower(text: str) -> str:
    # String.prototype.toLowerCase leaves U+0130 decomposed differently in a
    # few cases; handle the common Turkic dotted capital I like JavaScript.
    return text.replace("\u0130", "i\u0307").lower()


def _js_normalize_query_text(value: str) -> str:
    return _JS_SPACE_RUN.sub(" ", _js_lower(value)).strip(_JS_SPACE)


def _js_fold(text: str) -> str:
    return _JS_SPACE_RUN.sub(" ", _js_lower(text))


def _is_letter(char: str) -> bool:
    if not char:
        return False
    import unicodedata

    return unicodedata.category(char).startswith("L")


# --- value helpers ------------------------------------------------------------


def _is_record(value: Any) -> bool:
    return isinstance(value, dict)


def _record(value: Any, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise _fail(f"{label} must be an object.")
    return value


def _string_field(value: dict[str, Any], key: str, label: str) -> str:
    if key not in value or not isinstance(value[key], str):
        raise _fail(f"{label} {key} must be a string.")
    return value[key]


def _require_fields(value: dict[str, Any], fields: tuple[str, ...] | list[str], label: str) -> None:
    for field in fields:
        if field not in value:
            raise _fail(f"{label} is missing {field}.")


def _reject_fields(value: dict[str, Any], fields: tuple[str, ...], label: str) -> None:
    for field in fields:
        if field in value:
            raise _fail(f"{label} still contains {field}.")


def _reject_unknown(value: dict[str, Any], allowed: tuple[str, ...], label: str) -> None:
    for key in value:
        if key not in allowed:
            raise _fail(f"{label} has unknown field {key}.")


def _is_non_negative_safe_int(value: Any) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return 0 <= value <= _MAX_SAFE_INTEGER
    if isinstance(value, float):
        return value.is_integer() and 0 <= value <= _MAX_SAFE_INTEGER and math.copysign(1.0, value) > 0
    return False


def _same_json(left: Any, right: Any) -> bool:
    if isinstance(left, bool) or isinstance(right, bool):
        return isinstance(left, bool) and isinstance(right, bool) and left == right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return left == right
    if type(left) is not type(right) and not (isinstance(left, dict) and isinstance(right, dict)):
        return False
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(_same_json(left[k], right[k]) for k in left)
    if isinstance(left, list):
        return len(left) == len(right) and all(_same_json(a, b) for a, b in zip(left, right))
    return left == right


def _canonical_json(value: Any, depth: int = 0) -> Any:
    """Sorted-key copy used to compare authorization records, as canonicalizeJson does."""
    if depth > _MAX_BUNDLE_DEPTH:
        raise _fail("Receipt bundle contains circular reference.")
    if value is None or isinstance(value, (str, bool)):
        return value
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            raise _fail("Receipt bundle contains non-finite number.")
        return value
    if isinstance(value, list):
        return [_canonical_json(item, depth + 1) for item in value]
    if isinstance(value, dict):
        return {key: _canonical_json(value[key], depth + 1) for key in sorted(value, key=lambda k: k.encode("utf-16-be"))}
    raise _fail("Receipt bundle contains non-JSON value.")


def _js_json_stringify(value: Any) -> str:
    """JSON.stringify over a canonicalizeJson result (integral floats print as integers)."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if value.is_integer() and abs(value) < 1e21:
            return str(int(value))
        return repr(value)
    if isinstance(value, list):
        return "[" + ",".join(_js_json_stringify(item) for item in value) + "]"
    if isinstance(value, dict):
        return "{" + ",".join(
            json.dumps(key, ensure_ascii=False) + ":" + _js_json_stringify(item) for key, item in value.items()
        ) + "}"
    raise _fail("Receipt bundle contains non-JSON value.")


def _cbor(value: Any) -> bytes:
    """Canonical CBOR with the same number rules as @knolo/core."""
    if isinstance(value, float):
        if not value.is_integer() or abs(value) > _MAX_SAFE_INTEGER:
            raise ValueError("V5 CBOR numbers must be safe integers.")
        value = int(value)
    if isinstance(value, int) and not isinstance(value, bool) and abs(value) > 2**64 - 1:
        raise ValueError("V5 CBOR numbers must be safe integers.")
    if isinstance(value, list):
        return _cbor_list(value)
    if isinstance(value, dict):
        return _cbor_map(value)
    if isinstance(value, str):
        try:
            value.encode("utf-8")
        except UnicodeEncodeError as exc:
            raise ValueError("V5 CBOR strings must not contain lone surrogates.") from exc
    return _cbor_encode(value)


def _cbor_head(major: int, length: int) -> bytes:
    if length < 24:
        return bytes([(major << 5) | length])
    if length <= 0xFF:
        return bytes([(major << 5) | 24, length])
    if length <= 0xFFFF:
        return bytes([(major << 5) | 25]) + length.to_bytes(2, "big")
    if length <= 0xFFFFFFFF:
        return bytes([(major << 5) | 26]) + length.to_bytes(4, "big")
    return bytes([(major << 5) | 27]) + length.to_bytes(8, "big")


def _cbor_list(value: list[Any]) -> bytes:
    return _cbor_head(4, len(value)) + b"".join(_cbor(item) for item in value)


def _cbor_map(value: dict[str, Any]) -> bytes:
    entries = sorted(value.items(), key=lambda item: item[0].encode("utf-8"))
    return _cbor_head(5, len(entries)) + b"".join(_cbor(key) + _cbor(item) for key, item in entries)


def _query_record_digest(receipt: dict[str, Any]) -> str:
    body = {key: value for key, value in receipt.items() if key != "recordDigest"}
    return _digest_domain(_QUERY_DIGEST_DOMAIN, _cbor(body))


def _evidence_record_digest(receipt: dict[str, Any]) -> str:
    body = {key: value for key, value in receipt.items() if key != "recordDigest"}
    text = _js_json_stringify(_canonical_json(body))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# --- policy -------------------------------------------------------------------


def _policy_root(policy: Any) -> str:
    if not isinstance(policy, dict):
        raise ValueError("Unsupported V5 policy.")
    version = policy.get("version")
    default = policy.get("default")
    if isinstance(version, bool) or version != 1 or default not in ("allow", "deny") or not isinstance(default, str):
        raise ValueError("Unsupported V5 policy.")
    rules = policy.get("rules")
    if rules is None and "rules" not in policy:
        rules = []
    if rules is None:
        rules = []
    if not isinstance(rules, list):
        raise ValueError("Invalid V5 policy rule.")
    for rule in rules:
        if not isinstance(rule, dict):
            raise ValueError("Invalid V5 policy rule.")
        if rule.get("effect") not in ("allow", "deny") or rule.get("action") not in ("query", "read"):
            raise ValueError("Invalid V5 policy rule.")
        if "principal" in rule and (not rule["principal"] or not isinstance(rule["principal"], str)):
            raise ValueError("Invalid V5 policy principal.")
        if "kind" in rule and (not rule["kind"] or not isinstance(rule["kind"], str)):
            raise ValueError("Invalid V5 policy kind.")

    def rule_key(rule: dict[str, Any]) -> bytes:
        kind = rule["kind"].lower() if "kind" in rule else ""
        principal = rule["principal"] if "principal" in rule else ""
        return f"{rule['effect']}\0{rule['action']}\0{principal}\0{kind}".encode("utf-8")

    normalized = []
    for rule in sorted(rules, key=rule_key):
        item: dict[str, Any] = {"action": rule["action"], "effect": rule["effect"]}
        if "kind" in rule:
            item["kind"] = rule["kind"].lower()
        if "principal" in rule:
            item["principal"] = rule["principal"]
        normalized.append(item)
    body: dict[str, Any] = {"default": default}
    if normalized:
        body["rules"] = normalized
    return _digest_domain("policy", _cbor(body))


# --- plan replay ----------------------------------------------------------------


def _is_scalar(value: Any) -> bool:
    return value is None or isinstance(value, (bool, int, float, str))


_MISSING = object()


def _query_field(obj: Any, field: Any) -> Any:
    """Read a plan field. An absent meta key is _MISSING, which sorts after every present value."""
    if field == "id":
        return obj.id
    if field == "kind":
        return obj.kind
    if not isinstance(field, str):
        return _MISSING
    return obj.meta.get(field[5:], _MISSING)


def _same_scalar(actual: Any, expected: Any) -> bool:
    if isinstance(actual, bool) != isinstance(expected, bool):
        return False
    if isinstance(actual, str) and isinstance(expected, str):
        return _js_normalize_query_text(actual) == expected
    return actual == expected


def _compare_scalars(left: Any, right: Any) -> int:
    left_missing, right_missing = not _is_scalar(left), not _is_scalar(right)
    if left_missing or right_missing:
        return 0 if left_missing == right_missing else (1 if left_missing else -1)
    if isinstance(left, bool) != isinstance(right, bool):
        return _compare_utf8(_scalar_key(left), _scalar_key(right))
    if left == right:
        return 0
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return -1 if left < right else 1
    if isinstance(left, str) and isinstance(right, str):
        return _compare_utf8(_js_normalize_query_text(left), _js_normalize_query_text(right))
    if isinstance(left, bool) and isinstance(right, bool):
        return 1 if left else -1
    return _compare_utf8(_scalar_key(left), _scalar_key(right))


def _scalar_key(value: Any) -> str:
    if value is None:
        return "null:"
    if isinstance(value, bool):
        return f"boolean:{str(value).lower()}"
    if isinstance(value, (int, float)):
        return f"number:{value}"
    return f"string:{value}"


def _assert_plan(plan: Any) -> None:
    if not isinstance(plan, dict) or plan.get("version") != 1 or isinstance(plan.get("version"), bool) \
            or plan.get("source") != "knowledge-image-v5":
        raise ValueError("Malformed V5 query plan.")
    limit = plan.get("limit")
    if not _is_non_negative_safe_int(limit) or limit < 1 or limit > 1000:
        raise ValueError("V5 query plan limit must be between 1 and 1000.")
    kind = plan.get("kind")
    search = plan.get("search")
    if (kind is not None and not isinstance(kind, str)) or not isinstance(plan.get("filters"), list) \
            or (search is not None and (not isinstance(search, str) or len(search) == 0)):
        raise ValueError("Malformed V5 query plan.")
    if "orderBy" in plan:
        order = plan["orderBy"]
        if not isinstance(order, dict) or not isinstance(order.get("field"), str) \
                or order.get("direction") not in ("asc", "desc"):
            raise ValueError("Malformed V5 query plan ordering.")
    if "textQuery" not in plan:
        return
    if search is not None:
        raise ValueError("V5 query plan cannot set search and textQuery together.")
    text_query = plan["textQuery"]
    if not isinstance(text_query, dict) or text_query.get("mode") not in ("all", "any", "partial") \
            or text_query.get("rank") not in ("id", "relevance") or not isinstance(text_query.get("terms"), list):
        raise ValueError("Malformed V5 text query.")
    for term in text_query["terms"]:
        if not isinstance(term, dict) or not isinstance(term.get("text"), str) or len(term["text"]) == 0 \
                or not isinstance(term.get("phrase"), bool):
            raise ValueError("Malformed V5 text query term.")


def _decoded_lower(obj: Any) -> str:
    return _js_lower(obj.bytes.decode("utf-8", errors="replace"))


def _whole_word_count(text: str, term: str) -> int:
    needle = _js_normalize_query_text(term)
    haystack = _js_normalize_query_text(text)
    if not needle:
        return 0
    count = 0
    start = 0
    while start <= len(haystack) - len(needle):
        index = haystack.find(needle, start)
        if index < 0:
            break
        before = haystack[index - 1] if index > 0 else ""
        after_index = index + len(needle)
        after = haystack[after_index] if after_index < len(haystack) else ""
        if not _is_letter(before) and not _is_letter(after):
            count += 1
        start = index + 1
    return count


def _term_hits(text: str, terms: list[dict[str, Any]]) -> tuple[int, int]:
    matched = 0
    occurrences = 0
    for term in terms:
        count = _whole_word_count(text, term["text"])
        if count > 0:
            matched += 1
        occurrences += count
    return matched, occurrences


def _matches_plan(obj: Any, plan: dict[str, Any]) -> bool:
    if plan["kind"] is not None and obj.kind != plan["kind"]:
        return False
    for item in plan["filters"]:
        actual = _query_field(obj, item.get("field") if isinstance(item, dict) else None)
        expected = item.get("value") if isinstance(item, dict) else None
        if not _is_scalar(actual):
            return False
        if isinstance(actual, str) and isinstance(expected, str):
            if _js_normalize_query_text(actual) != expected:
                return False
        elif isinstance(actual, bool) != isinstance(expected, bool) or actual != expected:
            return False
    if "textQuery" in plan:
        text_query = plan["textQuery"]
        if len(text_query["terms"]) == 0:
            return False
        matched, _ = _term_hits(_decoded_lower(obj), text_query["terms"])
        return matched == len(text_query["terms"]) if text_query["mode"] == "all" else matched > 0
    if plan["search"] is not None:
        text = _js_normalize_query_text(obj.bytes.decode("utf-8", errors="replace"))
        if not all(term in text for term in plan["search"].split(" ")):
            return False
    return True


def _resolve_joins(objects: tuple[Any, ...], source: Any, joins: list[dict[str, Any]]) -> list[str] | None:
    if not joins:
        return []
    joined: list[str] = []
    for join in joins:
        value = _query_field(source, join.get("leftField"))
        left = _js_normalize_query_text(value) if isinstance(value, str) else value
        matches = [
            candidate.id
            for candidate in objects
            if (join.get("kind") is None or candidate.kind == join.get("kind"))
            and _is_scalar(left)
            and _same_scalar(_query_field(candidate, join.get("rightField")), left)
        ]
        if not matches:
            return None
        joined.extend(matches)
    return sorted(set(joined), key=lambda value: value.encode("utf-8"))


def _path_segment(obj: Any) -> str:
    value = obj.meta.get("path")
    if not isinstance(value, str):
        return ""
    parts = [part for part in re.split(r"[\\/]", value) if part]
    return parts[-1] if parts else ""


def _relevance(obj: Any, terms: list[dict[str, Any]]) -> tuple[int, int, int]:
    raw = _decoded_lower(obj)
    lines = re.split(r"\r?\n", raw)
    title = f"{_path_segment(obj).lower()}\n{lines[0] if lines else ''}"
    return _term_hits(raw, terms)[0], _term_hits(title, terms)[1], _term_hits("\n".join(lines[1:]), terms)[1]


def _replay_plan(image: Any, plan: dict[str, Any]) -> dict[str, Any]:
    from functools import cmp_to_key

    _assert_plan(plan)
    text_query = plan.get("textQuery")
    rank_by_relevance = bool(text_query) and text_query.get("rank") == "relevance"
    matched = []
    for obj in image.objects:
        if not _matches_plan(obj, plan):
            continue
        joined = _resolve_joins(image.objects, obj, plan.get("joins") or [])
        if joined is None:
            continue
        score = _relevance(obj, text_query["terms"]) if rank_by_relevance else None
        matched.append((obj, joined, score))

    def compare(left: tuple[Any, list[str], Any], right: tuple[Any, list[str], Any]) -> int:
        order = plan.get("orderBy")
        if order:
            lv = _query_field(left[0], order["field"])
            rv = _query_field(right[0], order["field"])
            comparison = _compare_scalars(lv, rv)
            if comparison != 0:
                if order["direction"] == "desc" and _is_scalar(lv) and _is_scalar(rv):
                    return -comparison
                return comparison
        if rank_by_relevance and left[2] is not None and right[2] is not None:
            for a, b in zip(right[2], left[2]):
                if a != b:
                    return -1 if a < b else 1
        return _compare_utf8(left[0].id, right[0].id)

    matched.sort(key=cmp_to_key(compare))
    selected = matched[: int(plan["limit"])]
    hits = []
    for obj, joined, _ in selected:
        hit: dict[str, Any] = {"objectId": obj.id, "kind": obj.kind}
        if joined:
            hit["joinedObjectIds"] = list(joined)
        hits.append(hit)
    plan_root = _digest_domain("query-plan", _cbor(plan))
    body: dict[str, Any] = {
        "stateRoot": image.state_root,
        "planRoot": plan_root,
        "objectIds": [hit["objectId"] for hit in hits],
    }
    if plan.get("joins"):
        body["joinedObjectIds"] = [hit.get("joinedObjectIds", []) for hit in hits]
    return {
        "planRoot": plan_root,
        "hits": hits,
        "resultRoot": _digest_domain("query-result", _cbor(body)),
    }


def _verify_query_result(image: Any, result: Any) -> None:
    if not isinstance(result, dict) or isinstance(result.get("version"), bool) or result.get("version") != 1 \
            or result.get("stateRoot") != image.state_root:
        raise ValueError("V5 query result state root mismatch.")
    expected = _replay_plan(image, result.get("plan"))
    hits = result.get("hits")
    if not isinstance(hits, list):
        raise ValueError("V5 query result root mismatch.")
    hits_match = len(expected["hits"]) == len(hits) and all(
        isinstance(actual, dict) and _cbor(exp) == _cbor(actual)
        for exp, actual in zip(expected["hits"], hits)
    )
    if expected["planRoot"] != result.get("planRoot") or expected["resultRoot"] != result.get("resultRoot") or not hits_match:
        raise ValueError("V5 query result root mismatch.")


# --- authorization --------------------------------------------------------------


def _authorize_hit(hit: dict[str, Any], policy: dict[str, Any], principal: str, action: str) -> bool:
    rules = policy.get("rules") or []
    kind = hit.get("kind")
    matches = [
        rule for rule in rules
        if isinstance(rule, dict) and rule.get("action") == action
        and ("principal" not in rule or rule["principal"] == principal)
        and ("kind" not in rule or (isinstance(rule["kind"], str) and isinstance(kind, str) and rule["kind"].lower() == kind))
    ]
    if any(rule.get("effect") == "deny" for rule in matches):
        return False
    if any(rule.get("effect") == "allow" for rule in matches):
        return True
    return policy.get("default") == "allow"


def _evaluate_policy(image: Any, query_result: dict[str, Any], policy: dict[str, Any], principal: str) -> dict[str, Any]:
    if not principal or not isinstance(principal, str):
        raise ValueError("V5 authorization principal must be non-empty.")
    _verify_query_result(image, query_result)
    policy_root = _policy_root(policy)
    if policy_root != image.commit.get("policyRoot"):
        raise ValueError("V5 policy root does not match the committed image.")
    allowed: list[Any] = []
    denied: list[Any] = []
    for hit in query_result["hits"]:
        (allowed if _authorize_hit(hit, policy, principal, "query") else denied).append(hit)
    decision = "allow" if not denied else ("deny" if not allowed else "partial")
    root = _digest_domain("authorization", _cbor({
        "action": "query",
        "allowedObjectIds": [hit.get("objectId") for hit in allowed],
        "decision": decision,
        "deniedObjectIds": [hit.get("objectId") for hit in denied],
        "planRoot": query_result.get("planRoot"),
        "policyRoot": policy_root,
        "principal": principal,
        "stateRoot": image.state_root,
    }))
    return {
        "version": 1,
        "stateRoot": image.state_root,
        "policyRoot": policy_root,
        "planRoot": query_result.get("planRoot"),
        "principal": principal,
        "action": "query",
        "decision": decision,
        "allowedHits": allowed,
        "deniedHits": denied,
        "authorizationRoot": root,
    }


# --- bundle parsing -------------------------------------------------------------


def _parse_redacted(value: Any) -> bool:
    if value is None:
        return False
    redacted = _record(value, "Receipt bundle redaction")
    _reject_unknown(redacted, ("caller",), "Receipt bundle redaction")
    if "caller" not in redacted or redacted["caller"] is not True:
        raise _fail("Receipt bundle redaction must name the caller.")
    return True


def _parse_caller(value: Any) -> None:
    caller = _record(value, "Receipt caller")
    _reject_unknown(caller, ("agentId", "runId", "sessionId"), "Receipt caller")
    if not _string_field(caller, "agentId", "Receipt caller"):
        raise _fail("Receipt caller agentId is empty.")
    for key in ("runId", "sessionId"):
        if key in caller and not isinstance(caller[key], str):
            raise _fail(f"Receipt caller {key} is invalid.")


def _parse_outcome(value: Any) -> None:
    outcome = _record(value, "Evidence outcome")
    _reject_unknown(outcome, ("status", "ok", "code", "roots"), "Evidence outcome")
    if "status" in outcome and not isinstance(outcome["status"], str):
        raise _fail("Evidence outcome status is invalid.")
    if "ok" in outcome and not isinstance(outcome["ok"], bool):
        raise _fail("Evidence outcome ok is invalid.")
    if "code" in outcome and not isinstance(outcome["code"], str):
        raise _fail("Evidence outcome code is invalid.")
    if "roots" in outcome:
        roots = _record(outcome["roots"], "Evidence outcome roots")
        for root in roots.values():
            if not isinstance(root, str):
                raise _fail("Evidence outcome roots are invalid.")


def _parse_bundle(value: Any) -> dict[str, Any]:
    bundle = _record(value, "Receipt bundle")
    _reject_unknown(bundle, ("version", "type", "pack", "principal", "policy", "redacted", "receipt"), "Receipt bundle")
    if bundle.get("version") != KNOLO_RECEIPT_BUNDLE_VERSION:
        raise _fail("Unsupported receipt bundle.")
    bundle_type = bundle.get("type")
    if bundle_type not in (OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION, KNOLO_MCP_EVIDENCE_RECEIPT_VERSION):
        raise _fail("Unsupported receipt bundle type.")
    pack = _record(bundle.get("pack"), "Receipt bundle pack")
    _reject_unknown(pack, ("byteSha256", "stateRoot", "reference"), "Receipt bundle pack")
    byte_sha256 = _string_field(pack, "byteSha256", "Receipt bundle pack")
    state_root = _string_field(pack, "stateRoot", "Receipt bundle pack")
    if not _HEX_64.fullmatch(byte_sha256) or not _STATE_ROOT.fullmatch(state_root):
        raise _fail("Receipt bundle pack pin is invalid.")
    if "reference" in pack:
        reference = _string_field(pack, "reference", "Receipt bundle pack")
        if not _PACK_REF.fullmatch(reference):
            raise _fail("Receipt bundle pack reference is invalid.")
    principal = _string_field(bundle, "principal", "Receipt bundle")
    if not principal:
        raise _fail("Receipt bundle principal is empty.")
    policy = bundle.get("policy")
    try:
        _policy_root(policy)
    except Exception as error:  # noqa: BLE001 - mirrors the TypeScript message wrapper
        raise _fail(f"Receipt bundle policy is invalid: {_message(error)}") from error
    redacted_caller = _parse_redacted(bundle.get("redacted"))
    receipt = _record(bundle.get("receipt"), "Receipt")
    if _string_field(receipt, "version", "Receipt") != bundle_type:
        raise _fail("Receipt version does not match the bundle type.")
    receipt_id = _string_field(receipt, "receiptId", "Receipt")
    pattern = _QUERY_ID if bundle_type == OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION else _EVIDENCE_ID
    if not pattern.fullmatch(receipt_id):
        raise _fail("Receipt id is invalid.")
    if not _string_field(receipt, "createdAt", "Receipt"):
        raise _fail("Receipt createdAt is empty.")
    if not _string_field(receipt, "imageId", "Receipt"):
        raise _fail("Receipt imageId is empty.")
    receipt_byte = _string_field(receipt, "byteSha256", "Receipt")
    receipt_state = _string_field(receipt, "stateRoot", "Receipt")
    if not _HEX_64.fullmatch(receipt_byte) or not _STATE_ROOT.fullmatch(receipt_state):
        raise _fail("Receipt image pin is invalid.")
    if "match" in receipt and (not isinstance(receipt["match"], str) or receipt["match"] not in _MATCHES):
        raise _fail("Query receipt match is invalid.")
    return {
        "type": bundle_type,
        "pack": pack,
        "principal": principal,
        "policy": policy,
        "redactedCaller": redacted_caller,
        "receipt": receipt,
        "receiptByteSha256": receipt_byte,
        "receiptStateRoot": receipt_state,
    }


def _message(error: BaseException) -> str:
    text = str(error)
    return text if text else "unknown error"


# --- query and evidence checks --------------------------------------------------


def _check_query_text(receipt: dict[str, Any], query_result: dict[str, Any]) -> None:
    query = receipt.get("query")
    plan = query_result.get("plan")
    text_query = plan.get("textQuery") if isinstance(plan, dict) else None
    terms = text_query.get("terms") if isinstance(text_query, dict) else None
    if not isinstance(query, str) or terms is None:
        return
    raw = _js_fold(query)
    unescaped = _js_fold(re.sub(r'\\(["\\])', r"\1", query))
    for term in terms:
        text = term["text"]
        if text not in raw and text not in unescaped:
            raise _fail("Receipt bundle query text does not match its plan.")


def _check_query_match(receipt: dict[str, Any], query_result: dict[str, Any], allowed: int) -> None:
    if "match" not in receipt:
        return
    match = receipt["match"]
    plan = query_result.get("plan")
    text_query = plan.get("textQuery") if isinstance(plan, dict) else None
    if text_query:
        hits = query_result.get("hits")
        none = (isinstance(hits, list) and len(hits) == 0) or len(text_query["terms"]) == 0
        if match != ("none" if none else text_query["mode"]):
            raise _fail("Receipt bundle match does not agree with its result.")
        return
    count = receipt["hitCount"] if "hitCount" in receipt and isinstance(receipt["hitCount"], (int, float)) \
        and not isinstance(receipt["hitCount"], bool) else allowed
    if (match == "none") != (count == 0):
        raise _fail("Receipt bundle match does not agree with its result.")


def _check_query_extras(receipt: dict[str, Any], image: Any, authorization: dict[str, Any], query_result: dict[str, Any]) -> None:
    _check_query_text(receipt, query_result)
    allowed_hits = authorization["allowedHits"]
    _check_query_match(receipt, query_result, len(allowed_hits))
    if "hitCount" in receipt:
        if not _is_non_negative_safe_int(receipt["hitCount"]) or receipt["hitCount"] != len(allowed_hits):
            raise _fail("Receipt bundle hit count mismatch.")
    if "durationMs" in receipt and not _is_non_negative_safe_int(receipt["durationMs"]):
        raise _fail("Receipt bundle duration is invalid.")
    returned = receipt.get("returned")
    if not isinstance(returned, list):
        raise _fail("Query receipt returned entries are invalid.")
    for entry in returned:
        span = _record(entry, "Query receipt span")
        _reject_unknown(span, ("objectId", "start", "end"), "Query receipt span")
        object_id = _string_field(span, "objectId", "Query receipt span")
        start = span.get("start")
        end = span.get("end")
        if not any(isinstance(hit, dict) and hit.get("objectId") == object_id for hit in allowed_hits) \
                or not _is_non_negative_safe_int(start) or not _is_non_negative_safe_int(end):
            raise _fail("Receipt bundle returned an unauthorized object.")
        obj = next((candidate for candidate in image.objects if candidate.id == object_id), None)
        if obj is None or end < start or end > len(obj.bytes):
            raise _fail("Receipt bundle evidence range is invalid.")


def _verify_query(bundle: dict[str, Any], image: Any) -> ReceiptBundleReportV1:
    receipt = bundle["receipt"]
    _require_fields(receipt, ("query", "queryResult", "authorization", "returned"), "Query receipt")
    if bundle["redactedCaller"]:
        _reject_fields(receipt, ("caller", "recordDigest"), "Redacted query receipt")
        _reject_unknown(receipt, _QUERY_FIELDS, "Redacted query receipt")
    else:
        _require_fields(receipt, ("caller", "recordDigest"), "Query receipt")
        _reject_unknown(receipt, _QUERY_FIELDS, "Query receipt")
        digest = _string_field(receipt, "recordDigest", "Query receipt")
        # A value canonical CBOR cannot encode (a non-integer number, say) makes
        # @knolo/core throw that encoding error directly, so do the same.
        expected_digest = _query_record_digest(receipt)
        if not _STATE_ROOT.fullmatch(digest) or digest != expected_digest:
            raise _fail("Receipt bundle record digest mismatch.")
        _parse_caller(receipt["caller"])
    if not _string_field(receipt, "query", "Query receipt"):
        raise _fail("Query receipt is missing the query text.")
    query_result = receipt["queryResult"]
    try:
        _verify_query_result(image, query_result)
    except Exception as error:  # noqa: BLE001
        raise _fail(f"Receipt bundle query result mismatch: {_message(error)}") from error
    try:
        expected = _evaluate_policy(image, query_result, bundle["policy"], bundle["principal"])
    except Exception as error:  # noqa: BLE001
        raise _fail(f"Receipt bundle authorization mismatch: {_message(error)}") from error
    authorization_record = _record(receipt["authorization"], "Receipt bundle authorization")
    if not _same_json(_canonical_json(expected), _canonical_json(authorization_record)):
        raise _fail("Receipt bundle authorization mismatch.")
    _check_query_extras(receipt, image, expected, query_result)
    return ReceiptBundleReportV1(
        type=OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
        receipt_id=_string_field(receipt, "receiptId", "Query receipt"),
        byte_sha256=bundle["pack"]["byteSha256"],
        state_root=image.state_root,
        principal=bundle["principal"],
        redacted_caller=bundle["redactedCaller"],
        integrity="record-and-replay",
        decision=expected["decision"],
    )


def _verify_evidence(bundle: dict[str, Any], image: Any) -> ReceiptBundleReportV1:
    receipt = bundle["receipt"]
    _require_fields(receipt, ("tool", "graphSha256", "outcome"), "Evidence receipt")
    if bundle["redactedCaller"]:
        _reject_fields(receipt, ("caller", "recordDigest"), "Redacted evidence receipt")
        _reject_unknown(receipt, _EVIDENCE_FIELDS, "Redacted evidence receipt")
        _reject_unknown(_record(receipt["outcome"], "Evidence outcome"), ("status", "ok", "code", "roots"), "Redacted evidence outcome")
    else:
        _require_fields(receipt, ("caller", "recordDigest"), "Evidence receipt")
        _reject_unknown(receipt, _EVIDENCE_FIELDS, "Evidence receipt")
        digest = _string_field(receipt, "recordDigest", "Evidence receipt")
        if not _HEX_64.fullmatch(digest) or digest != _evidence_record_digest(receipt):
            raise _fail("Receipt bundle record digest mismatch.")
        _parse_caller(receipt["caller"])
    tool = _string_field(receipt, "tool", "Evidence receipt")
    if tool not in _EVIDENCE_TOOLS:
        raise _fail("Evidence receipt tool is not a Knolo evidence tool.")
    graph = receipt["graphSha256"]
    if not (graph is None or (isinstance(graph, str) and _HEX_64.fullmatch(graph))):
        raise _fail("Evidence receipt graph digest is invalid.")
    _parse_outcome(receipt["outcome"])
    return ReceiptBundleReportV1(
        type=KNOLO_MCP_EVIDENCE_RECEIPT_VERSION,
        receipt_id=_string_field(receipt, "receiptId", "Evidence receipt"),
        byte_sha256=bundle["pack"]["byteSha256"],
        state_root=image.state_root,
        principal=bundle["principal"],
        redacted_caller=bundle["redactedCaller"],
        integrity="record-and-pins",
        tool=tool,
        tool_replayed=False,
    )


# --- public API -----------------------------------------------------------------


def _image_bytes(image: Any) -> bytes:
    if isinstance(image, (bytes, bytearray, memoryview)):
        return bytes(image)
    if isinstance(image, (str, os.PathLike)):
        with open(image, "rb") as handle:
            return handle.read()
    raise ReceiptBundleError("Receipt bundle image must be bytes or a file path.")


def _reject_unsafe_integers(value: Any, depth: int = 0) -> None:
    """Reject integers JavaScript cannot represent exactly (|n| > 2^53 - 1).

    Python reads such JSON integers exactly while `JSON.parse` rounds them, so
    the two verifiers would digest different records. Rejecting them keeps the
    verdict identical instead of silently diverging.
    """
    if depth > _MAX_BUNDLE_DEPTH:
        return
    if isinstance(value, bool):
        return
    if isinstance(value, int):
        if abs(value) > _MAX_SAFE_INTEGER:
            raise ReceiptBundleError("Receipt bundle JSON integers must be safe integers.")
        return
    if isinstance(value, dict):
        for item in value.values():
            _reject_unsafe_integers(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            _reject_unsafe_integers(item, depth + 1)


def parse_receipt_bundle_json(raw: bytes | str) -> Any:
    """Parse bundle JSON: UTF-8 only (a leading BOM is skipped, as the CLI does), no NaN or Infinity.

    Integers outside the JavaScript safe range are rejected, since Python
    would otherwise read them exactly where `JSON.parse` rounds them.
    """
    if isinstance(raw, str):
        data = raw.encode("utf-8")
    else:
        data = bytes(raw)
    if len(data) > _MAX_RAW_BUNDLE_BYTES:
        raise ReceiptBundleError("Receipt bundle is larger than 16 MiB.")
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ReceiptBundleError("Receipt bundle is not valid UTF-8.") from exc
    if text.startswith("\ufeff"):
        text = text[1:]

    def reject_constant(name: str) -> Any:
        raise ReceiptBundleError("Receipt bundle JSON is invalid.")

    def parse_int(text_value: str) -> int:
        value = int(text_value)
        if abs(value) > _MAX_SAFE_INTEGER:
            raise ReceiptBundleError("Receipt bundle JSON integers must be safe integers.")
        return value

    try:
        return json.loads(text, parse_constant=reject_constant, parse_int=parse_int)
    except ReceiptBundleError:
        raise
    except (ValueError, RecursionError) as exc:
        raise ReceiptBundleError("Receipt bundle JSON is invalid.") from exc


def verify_receipt_bundle_v1(bundle: Any, image: Any) -> ReceiptBundleReportV1:
    """Verify a parsed `knolo-receipt-bundle-v1` bundle against image bytes or an image path.

    Raises ReceiptBundleError with the same message `verifyKnoloReceiptBundleV1` throws.
    Internal helpers mirror TypeScript code that throws plain errors; those are
    re-raised here as ReceiptBundleError with the message unchanged, so callers
    only ever see the one error type.
    """
    try:
        return _verify_receipt_bundle_v1(bundle, image)
    except ReceiptBundleError:
        raise
    except ValueError as exc:
        raise ReceiptBundleError(str(exc)) from exc


def _verify_receipt_bundle_v1(bundle: Any, image: Any) -> ReceiptBundleReportV1:
    _reject_unsafe_integers(bundle)
    parsed = _parse_bundle(bundle)
    data = _image_bytes(image)
    byte_sha256 = hashlib.sha256(data).hexdigest()
    if byte_sha256 != parsed["pack"]["byteSha256"] or byte_sha256 != parsed["receiptByteSha256"]:
        raise _fail("Receipt bundle pack byte digest mismatch.")
    verification = verify_knowledge_image_v5(data)
    if not getattr(verification, "valid", True):
        raise _fail("Receipt bundle image is invalid.")
    mounted = mount_knowledge_image_v5(data)
    if mounted.state_root != parsed["pack"]["stateRoot"] or mounted.state_root != parsed["receiptStateRoot"]:
        raise _fail("Receipt bundle state root mismatch.")
    if _policy_root(parsed["policy"]) != mounted.commit.get("policyRoot"):
        raise _fail("Receipt bundle policy root mismatch.")
    if parsed["type"] == OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION:
        return _verify_query(parsed, mounted)
    return _verify_evidence(parsed, mounted)


def cite_receipt_bundle_v1(raw_bundle: bytes, image: Any) -> ReceiptBundleCitation:
    """Verify the bundle bytes, then return the `knolo-verified-answer-v1` object for those exact bytes.

    Nothing is returned unless verification succeeds. The object covers the
    bundle file and the pack pin. It does not cover an answer sentence.
    """
    raw = bytes(raw_bundle)
    bundle = parse_receipt_bundle_json(raw)
    report = verify_receipt_bundle_v1(bundle, image)
    pack = bundle["pack"]
    answer_pack: dict[str, Any] = {"byteSha256": pack["byteSha256"], "stateRoot": pack["stateRoot"]}
    if "reference" in pack:
        answer_pack["reference"] = pack["reference"]
    answer = {
        "version": KNOLO_VERIFIED_ANSWER_VERSION,
        "bundleSha256": "sha256-" + hashlib.sha256(raw).hexdigest(),
        "pack": answer_pack,
    }
    return ReceiptBundleCitation(report=report, answer=answer)

