"""KITE certificate replay.

The world snapshot is the derivation input. This module does not search an image.
A passing replay means the certificate matches the declared rules and changes.
"""

from __future__ import annotations

import itertools
from dataclasses import dataclass

from .errors import InvalidKnowledgeImageError
from .jsoncanon import Json, JsonError, parse_json, stringify
from .v5 import _cbor_encode, _digest_domain

_KITE_WORLD_FORMAT = "knolo-kite-world-1"
_KITE_RULES_FORMAT = "knolo-kite-rules-1"
_KITE_COMPLETENESS_FORMAT = "knolo-kite-completeness-1"
_KITE_CHANGE_KINDS = frozenset({"retract", "amend", "conflict"})
_KITE_WORLD_LABELS = frozenset(
    {
        "SUPPORTED_CLOSED",
        "SUPPORTED_OPEN_WORLD",
        "REFUTED",
        "CONFLICTED",
        "UNDERDETERMINED",
    }
)
_KITE_CERTIFICATE_VERDICTS = frozenset(
    {
        "WARRANTED_IN_SCOPE",
        "REFUTED_IN_SCOPE",
        "SUPPORTED_OPEN_WORLD",
        "CONFLICTED",
        "UNDERDETERMINED",
    }
)
_MAX_U64 = (1 << 64) - 1


@dataclass
class KiteDerivation:
    verdict: str
    base_world: str | None
    question: str
    as_of: str | None
    state_root: str
    semantic_root: str | None
    agrees: bool
    witness: list[str] | None
    worlds_checked: int
    variants_checked: int
    counterfactual_changes: int
    invariance_root: str | None
    negative_collections: list[str]
    obligation_ids: list[str]
    source_partitions: list[str]
    met: list[str]
    unmet: list[str]


@dataclass
class KiteVerification:
    ok: bool
    code: str
    message: str


@dataclass
class _Obligation:
    id: str
    kind: str
    met: bool
    hit_ids: list[str]
    sources: list[str]


@dataclass
class _Change:
    id: str
    kind: str
    obligation_id: str


@dataclass
class _Conflict:
    left: str
    right: str


@dataclass
class _CompletenessRule:
    id: str
    collection: str
    obligation_id: str


@dataclass
class _Declaration:
    id: str
    collection: str
    signed: bool


@dataclass
class _Rules:
    format: str
    proposition: str
    support: list[str]
    oppose: list[str]
    require: list[str]
    conflicts: list[_Conflict]
    completeness: list[_CompletenessRule]


@dataclass
class _Bounds:
    max_graph_nodes: int
    max_variants: int
    max_counterfactual_changes: int
    max_retrievals: int


@dataclass
class _World:
    format: str
    question: str
    as_of: str | None
    state_root: str
    semantic_root: str | None
    obligations: list[_Obligation]
    rules: _Rules
    declarations: list[_Declaration]
    changes: list[_Change]
    bounds: _Bounds


def derive_kite_world(world_json: str) -> KiteDerivation:
    if not isinstance(world_json, str):
        raise ValueError("world_json must be a string")
    try:
        parsed = parse_json(world_json)
    except RecursionError as error:
        raise ValueError("JSON nesting exceeds limit") from error
    world = _parse_world(parsed)
    return _derive_world(world)


def replay_kite_certificate(world_json: str, certificate_json: str) -> KiteVerification:
    if not isinstance(world_json, str):
        return KiteVerification(False, "KITE_CERTIFICATE_MISMATCH", "world_json must be a string")
    if not isinstance(certificate_json, str):
        return KiteVerification(
            False, "KITE_CERTIFICATE_MISMATCH", "certificate_json must be a string"
        )
    try:
        derived = derive_kite_world(world_json)
    except (JsonError, ValueError, RecursionError, OverflowError, InvalidKnowledgeImageError) as error:
        return KiteVerification(False, "KITE_CERTIFICATE_MISMATCH", str(error))
    try:
        claimed = _parse_certificate(parse_json(certificate_json))
    except (JsonError, ValueError, RecursionError, OverflowError) as error:
        return KiteVerification(False, "KITE_CERTIFICATE_MISMATCH", str(error))
    if derived.verdict == "BOUND_EXCEEDED" or derived.invariance_root is None:
        return KiteVerification(
            False, "KITE_CERTIFICATE_MISMATCH", "An unfinished search is not a certificate."
        )
    if claimed != derived:
        return KiteVerification(
            False, "KITE_CERTIFICATE_MISMATCH", "Certificate does not match a fresh derivation."
        )
    return KiteVerification(True, "", "")


def _derive_world(world: _World) -> KiteDerivation:
    obligation_ids = sorted(item.id for item in world.obligations)
    source_partitions = sorted(
        {source for item in world.obligations if item.met for source in item.sources}
    )
    negative_collections = sorted({rule.collection for rule in world.rules.completeness})
    met = [item.id for item in world.obligations if item.met]
    unmet = [item.id for item in world.obligations if not item.met]
    try:
        count = _subset_count(
            len(world.changes),
            world.bounds.max_counterfactual_changes,
            max_value=min(world.bounds.max_variants, _MAX_U64),
        )
    except ValueError:
        return _empty_bound(obligation_ids, source_partitions, negative_collections, met, unmet)
    if count > world.bounds.max_variants:
        return _empty_bound(obligation_ids, source_partitions, negative_collections, met, unmet)
    limit = min(world.bounds.max_counterfactual_changes, len(world.changes))
    worlds: list[tuple[list[str], str]] = []
    for size in range(limit + 1):
        for subset in _combinations(world.changes, size):
            met_now = _apply(world.obligations, subset)
            worlds.append(([change.id for change in subset], _label(world, met_now)))
    base = worlds[0][1] if worlds else "UNDERDETERMINED"
    agrees = all(item[1] == base for item in worlds)
    witness = next((item[0] for item in worlds if item[1] != base), None)
    return KiteDerivation(
        _scope_verdict(base, agrees),
        base,
        world.question,
        world.as_of,
        world.state_root,
        world.semantic_root,
        agrees,
        witness,
        len(worlds),
        len(worlds),
        len(witness) if witness is not None else 0,
        _invariance_root(world),
        negative_collections,
        obligation_ids,
        source_partitions,
        met,
        unmet,
    )


def _empty_bound(
    obligation_ids: list[str],
    source_partitions: list[str],
    negative_collections: list[str],
    met: list[str],
    unmet: list[str],
) -> KiteDerivation:
    return KiteDerivation(
        "BOUND_EXCEEDED",
        None,
        "",
        None,
        "",
        None,
        False,
        None,
        0,
        0,
        0,
        None,
        negative_collections,
        obligation_ids,
        source_partitions,
        met,
        unmet,
    )


def _label(world: _World, met: set[str]) -> str:
    support = any(item in met for item in world.rules.support)
    oppose = any(item in met for item in world.rules.oppose)
    signed = {item.id for item in world.declarations if item.signed}
    undeclared = {
        rule.obligation_id for rule in world.rules.completeness if rule.id not in signed
    }
    # An absence counts only when every rule for the obligation is signed.
    covered = {
        rule.obligation_id
        for rule in world.rules.completeness
        if rule.obligation_id not in met and rule.obligation_id not in undeclared
    }
    open_require = any(item not in met and item not in covered for item in world.rules.require)
    if oppose and not support:
        return "REFUTED"
    if open_require:
        return "UNDERDETERMINED"
    paired = any(pair.left in met and pair.right in met for pair in world.rules.conflicts)
    if (support and oppose) or paired:
        return "CONFLICTED"
    if any(item not in met and item in covered for item in world.rules.require):
        return "REFUTED"
    gap = any(rule.id not in signed for rule in world.rules.completeness)
    if support and gap:
        return "SUPPORTED_OPEN_WORLD"
    if support:
        return "SUPPORTED_CLOSED"
    return "UNDERDETERMINED"


def _scope_verdict(base: str, agrees: bool) -> str:
    if agrees and base == "SUPPORTED_CLOSED":
        return "WARRANTED_IN_SCOPE"
    if agrees and base == "REFUTED":
        return "REFUTED_IN_SCOPE"
    if not agrees and base == "SUPPORTED_CLOSED":
        return "SUPPORTED_OPEN_WORLD"
    if not agrees and base == "REFUTED":
        return "UNDERDETERMINED"
    if base == "SUPPORTED_CLOSED":
        return "WARRANTED_IN_SCOPE"
    if base == "REFUTED":
        return "REFUTED_IN_SCOPE"
    return base


def _apply(obligations: list[_Obligation], changes: list[_Change]) -> set[str]:
    met = {item.id for item in obligations if item.met}
    for change in changes:
        if change.kind == "retract":
            met.discard(change.obligation_id)
        elif change.kind in _KITE_CHANGE_KINDS:
            met.add(change.obligation_id)
        else:
            raise ValueError("change kind must be retract, amend, or conflict")
    return met


def _combinations(changes: list[_Change], size: int) -> list[list[_Change]]:
    if isinstance(size, bool) or not isinstance(size, int) or size < 0:
        raise ValueError("combination size must be a non-negative integer")
    if size == 0:
        return [[]]
    if size > len(changes):
        return []
    return [list(subset) for subset in itertools.combinations(changes, size)]


def _subset_count(change_count: int, max_changes: int, *, max_value: int = _MAX_U64) -> int:
    if (
        isinstance(change_count, bool)
        or not isinstance(change_count, int)
        or change_count < 0
        or isinstance(max_changes, bool)
        or not isinstance(max_changes, int)
        or max_changes < 0
    ):
        raise ValueError("subset counts must be non-negative integers")
    if isinstance(max_value, bool) or not isinstance(max_value, int) or max_value < 0:
        raise ValueError("max_value must be a non-negative integer")
    cap = min(max_value, _MAX_U64)
    limit = min(max_changes, change_count)
    total = 0
    for size in range(limit + 1):
        total += _binomial(change_count, size, max_value=cap - total)
        if total > cap:
            raise ValueError("variant count overflow")
    return total


def _binomial(count: int, choose: int, *, max_value: int = _MAX_U64) -> int:
    if (
        isinstance(count, bool)
        or not isinstance(count, int)
        or count < 0
        or isinstance(choose, bool)
        or not isinstance(choose, int)
        or choose < 0
    ):
        raise ValueError("binomial arguments must be non-negative integers")
    if isinstance(max_value, bool) or not isinstance(max_value, int) or max_value < 0:
        raise ValueError("max_value must be a non-negative integer")
    if choose > count:
        return 0
    cap = min(max_value, _MAX_U64)
    k = min(choose, count - choose)
    result = 1
    if result > cap:
        raise ValueError("variant count overflow")
    for index in range(1, k + 1):
        result *= count - k + index
        if result % index:
            raise ValueError("variant count is not an integer")
        result //= index
        if result > cap:
            raise ValueError("variant count overflow")
    return result


def _invariance_root(world: _World) -> str:
    return _digest_domain("kite-invariance", _cbor_encode(_invariance_value(world)))


def _invariance_value(world: _World) -> dict:
    obligations = sorted(world.obligations, key=lambda item: item.id)
    return {
        "asOf": world.as_of,
        "bounds": {
            "maxCounterfactualChanges": world.bounds.max_counterfactual_changes,
            "maxGraphNodes": world.bounds.max_graph_nodes,
            "maxRetrievals": world.bounds.max_retrievals,
            "maxVariants": world.bounds.max_variants,
        },
        "changes": [
            {"id": change.id, "kind": change.kind, "obligationId": change.obligation_id}
            for change in world.changes
        ],
        "completeness": [
            {"collection": item.collection, "id": item.id, "signed": item.signed}
            for item in world.declarations
        ],
        "format": world.format,
        "obligations": [
            {
                "hitIds": list(item.hit_ids),
                "id": item.id,
                "kind": item.kind,
                "met": item.met,
                "sources": sorted(item.sources),
            }
            for item in obligations
        ],
        "question": world.question,
        "rules": {
            "completeness": [
                {
                    "collection": rule.collection,
                    "id": rule.id,
                    "obligationId": rule.obligation_id,
                }
                for rule in world.rules.completeness
            ],
            "conflicts": [
                {"left": pair.left, "right": pair.right} for pair in world.rules.conflicts
            ],
            "format": world.rules.format,
            "oppose": list(world.rules.oppose),
            "proposition": world.rules.proposition,
            "require": list(world.rules.require),
            "support": list(world.rules.support),
        },
        "semanticRoot": world.semantic_root,
        "stateRoot": world.state_root,
    }


def _parse_world(value: Json) -> _World:
    _expect_keys(
        value,
        [
            "asOf",
            "bounds",
            "changes",
            "completeness",
            "format",
            "obligations",
            "question",
            "rules",
            "semanticRoot",
            "stateRoot",
        ],
    )
    if _text(value, "format") != _KITE_WORLD_FORMAT:
        raise ValueError("world format is not knolo-kite-world-1")
    bounds_json = _get(value, "bounds")
    _expect_keys(
        bounds_json,
        ["maxCounterfactualChanges", "maxGraphNodes", "maxRetrievals", "maxVariants"],
    )
    rules_json = _get(value, "rules")
    _expect_keys(
        rules_json,
        ["completeness", "conflicts", "format", "oppose", "proposition", "require", "support"],
    )
    rules_format = _text(rules_json, "format")
    if rules_format != _KITE_RULES_FORMAT:
        raise ValueError("rules format is not knolo-kite-rules-1")
    completeness_json = _get(value, "completeness")
    _expect_keys(completeness_json, ["declarations", "format"])
    completeness_format = _text(completeness_json, "format")
    if completeness_format != _KITE_COMPLETENESS_FORMAT:
        raise ValueError("completeness format is not knolo-kite-completeness-1")

    obligations = [_parse_obligation(item) for item in _array(_get(value, "obligations"))]
    known_obligations: set[str] = set()
    for obligation in obligations:
        if obligation.id in known_obligations:
            raise ValueError("obligation id must be unique")
        known_obligations.add(obligation.id)

    completeness_rules: list[_CompletenessRule] = []
    rules_by_id: dict[str, _CompletenessRule] = {}
    for rule_json in _array(_get(rules_json, "completeness")):
        _expect_keys(rule_json, ["collection", "id", "obligationId"])
        rule = _CompletenessRule(
            _text(rule_json, "id"),
            _text(rule_json, "collection"),
            _text(rule_json, "obligationId"),
        )
        if rule.id in rules_by_id:
            raise ValueError("completeness rule id must be unique")
        if rule.obligation_id not in known_obligations:
            raise ValueError("completeness rule must name an obligation in the world")
        rules_by_id[rule.id] = rule
        completeness_rules.append(rule)

    declarations: list[_Declaration] = []
    seen_declarations: set[str] = set()
    for item in _array(_get(completeness_json, "declarations")):
        _expect_keys(item, ["collection", "id", "signed"])
        declaration = _Declaration(
            _text(item, "id"),
            _text(item, "collection"),
            _boolean(item, "signed"),
        )
        if declaration.id not in rules_by_id or declaration.id in seen_declarations:
            raise ValueError("a declaration must name one completeness rule once")
        rule = rules_by_id[declaration.id]
        if declaration.collection != rule.collection or declaration.signed is not True:
            raise ValueError("a declaration must repeat the rule collection and be signed")
        seen_declarations.add(declaration.id)
        declarations.append(declaration)

    changes: list[_Change] = []
    seen_changes: set[str] = set()
    for change_json in _array(_get(value, "changes")):
        _expect_keys(change_json, ["id", "kind", "obligationId"])
        change = _Change(
            _text(change_json, "id"),
            _text(change_json, "kind"),
            _text(change_json, "obligationId"),
        )
        if change.id in seen_changes:
            raise ValueError("change id must be unique")
        if change.kind not in _KITE_CHANGE_KINDS:
            raise ValueError("change kind must be retract, amend, or conflict")
        if change.obligation_id not in known_obligations:
            raise ValueError("a change must name an obligation in the world")
        seen_changes.add(change.id)
        changes.append(change)

    return _World(
        _KITE_WORLD_FORMAT,
        _text(value, "question"),
        _optional_text(_get(value, "asOf")),
        _text(value, "stateRoot"),
        _optional_text(_get(value, "semanticRoot")),
        obligations,
        _Rules(
            rules_format,
            _text(rules_json, "proposition"),
            _string_array(_get(rules_json, "support")),
            _string_array(_get(rules_json, "oppose")),
            _string_array(_get(rules_json, "require")),
            [
                _Conflict(_text(pair, "left"), _text(pair, "right"))
                for pair in _array(_get(rules_json, "conflicts"))
                if _expect_keys(pair, ["left", "right"]) or True
            ],
            completeness_rules,
        ),
        declarations,
        changes,
        _Bounds(
            _integer(bounds_json, "maxGraphNodes"),
            _integer(bounds_json, "maxVariants"),
            _integer(bounds_json, "maxCounterfactualChanges"),
            _integer(bounds_json, "maxRetrievals"),
        ),
    )


def _parse_obligation(value: Json) -> _Obligation:
    _expect_keys(value, ["hitIds", "id", "kind", "met", "sources"])
    return _Obligation(
        _text(value, "id"),
        _text(value, "kind"),
        _boolean(value, "met"),
        _string_array(_get(value, "hitIds")),
        _string_array(_get(value, "sources")),
    )


def _parse_certificate(value: Json) -> KiteDerivation:
    _expect_keys(
        value,
        [
            "agrees",
            "asOf",
            "baseWorld",
            "counterfactualChanges",
            "format",
            "invarianceRoot",
            "met",
            "negativeCollections",
            "obligationIds",
            "question",
            "semanticRoot",
            "sourcePartitions",
            "stateRoot",
            "unmet",
            "variantsChecked",
            "verdict",
            "witness",
            "worldsChecked",
        ],
    )
    if _text(value, "format") != "knolo-kite-certificate-1":
        raise ValueError("certificate format is not knolo-kite-certificate-1")
    verdict = _text(value, "verdict")
    if verdict == "BOUND_EXCEEDED":
        raise ValueError("An unfinished search is not a certificate.")
    if verdict not in _KITE_CERTIFICATE_VERDICTS:
        raise ValueError(f"unsupported certificate verdict: {verdict}")
    base_world = _text(value, "baseWorld")
    if base_world not in _KITE_WORLD_LABELS:
        raise ValueError(f"unsupported certificate baseWorld: {base_world}")
    agrees = _boolean(value, "agrees")
    witness = _optional_string_array(_get(value, "witness"))
    worlds_checked = _integer(value, "worldsChecked")
    variants_checked = _integer(value, "variantsChecked")
    counterfactual_changes = _integer(value, "counterfactualChanges")
    invariance_root = _text(value, "invarianceRoot")
    if not invariance_root:
        raise ValueError("invarianceRoot must be non-empty")
    if worlds_checked < 1 or worlds_checked != variants_checked:
        raise ValueError("worldsChecked and variantsChecked must match and be >= 1")
    if agrees and (witness is not None or counterfactual_changes != 0):
        raise ValueError("agreeing certificate must have null witness and 0 counterfactualChanges")
    if not agrees and (witness is None or counterfactual_changes != len(witness)):
        raise ValueError("disagreeing certificate witness must match counterfactualChanges")
    return KiteDerivation(
        verdict,
        base_world,
        _text(value, "question"),
        _optional_text(_get(value, "asOf")),
        _text(value, "stateRoot"),
        _optional_text(_get(value, "semanticRoot")),
        agrees,
        witness,
        worlds_checked,
        variants_checked,
        counterfactual_changes,
        invariance_root,
        _string_array(_get(value, "negativeCollections")),
        _string_array(_get(value, "obligationIds")),
        _string_array(_get(value, "sourcePartitions")),
        _string_array(_get(value, "met")),
        _string_array(_get(value, "unmet")),
    )


def _require_non_bool_uint(value: int, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0 or value > _MAX_U64:
        raise ValueError(f"{label} must be a non-negative integer")
    return value


def _require_str_list(values: object, label: str) -> list[str]:
    if not isinstance(values, list) or not all(isinstance(item, str) for item in values):
        raise ValueError(f"{label} must be a list of strings")
    return values


def certificate_json(derived: KiteDerivation) -> str:
    if not isinstance(derived, KiteDerivation):
        raise ValueError("derived must be a KiteDerivation")
    if (
        derived.verdict == "BOUND_EXCEEDED"
        or derived.base_world is None
        or derived.invariance_root is None
    ):
        raise ValueError("An unfinished search is not a certificate.")
    if derived.verdict not in _KITE_CERTIFICATE_VERDICTS:
        raise ValueError(f"unsupported certificate verdict: {derived.verdict}")
    if derived.base_world not in _KITE_WORLD_LABELS:
        raise ValueError(f"unsupported certificate baseWorld: {derived.base_world}")
    if not isinstance(derived.invariance_root, str) or not derived.invariance_root:
        raise ValueError("invariance_root must be a non-empty string")
    if not isinstance(derived.question, str) or not isinstance(derived.state_root, str):
        raise ValueError("question and state_root must be strings")
    if derived.as_of is not None and not isinstance(derived.as_of, str):
        raise ValueError("as_of must be a string or None")
    if derived.semantic_root is not None and not isinstance(derived.semantic_root, str):
        raise ValueError("semantic_root must be a string or None")
    if not isinstance(derived.agrees, bool):
        raise ValueError("agrees must be a boolean")
    worlds_checked = _require_non_bool_uint(derived.worlds_checked, "worlds_checked")
    variants_checked = _require_non_bool_uint(derived.variants_checked, "variants_checked")
    counterfactual_changes = _require_non_bool_uint(
        derived.counterfactual_changes, "counterfactual_changes"
    )
    if worlds_checked < 1 or worlds_checked != variants_checked:
        raise ValueError("worlds_checked and variants_checked must match and be >= 1")
    if derived.agrees:
        if derived.witness is not None or counterfactual_changes != 0:
            raise ValueError(
                "agreeing certificate must have null witness and 0 counterfactualChanges"
            )
    else:
        witness = _require_str_list(derived.witness, "witness")
        if counterfactual_changes != len(witness):
            raise ValueError(
                "disagreeing certificate witness must match counterfactualChanges"
            )
    _require_str_list(derived.negative_collections, "negative_collections")
    _require_str_list(derived.obligation_ids, "obligation_ids")
    _require_str_list(derived.source_partitions, "source_partitions")
    _require_str_list(derived.met, "met")
    _require_str_list(derived.unmet, "unmet")
    return stringify(
        Json.object(
            [
                ("agrees", Json.bool(derived.agrees)),
                ("asOf", Json.string(derived.as_of) if derived.as_of is not None else Json.null()),
                ("baseWorld", Json.string(derived.base_world or "")),
                ("counterfactualChanges", Json.int(derived.counterfactual_changes)),
                ("format", Json.string("knolo-kite-certificate-1")),
                ("invarianceRoot", Json.string(derived.invariance_root or "")),
                ("met", Json.array([Json.string(item) for item in derived.met])),
                (
                    "negativeCollections",
                    Json.array([Json.string(item) for item in derived.negative_collections]),
                ),
                ("obligationIds", Json.array([Json.string(item) for item in derived.obligation_ids])),
                ("question", Json.string(derived.question)),
                (
                    "semanticRoot",
                    Json.string(derived.semantic_root)
                    if derived.semantic_root is not None
                    else Json.null(),
                ),
                (
                    "sourcePartitions",
                    Json.array([Json.string(item) for item in derived.source_partitions]),
                ),
                ("stateRoot", Json.string(derived.state_root)),
                ("unmet", Json.array([Json.string(item) for item in derived.unmet])),
                ("variantsChecked", Json.int(derived.variants_checked)),
                ("verdict", Json.string(derived.verdict)),
                (
                    "witness",
                    Json.array([Json.string(item) for item in derived.witness])
                    if derived.witness is not None
                    else Json.null(),
                ),
                ("worldsChecked", Json.int(derived.worlds_checked)),
            ]
        )
    )


def _expect_keys(value: Json, expected: list[str]) -> None:
    raw = value.as_object()
    if raw is None:
        raise ValueError("expected an object")
    actual_keys = sorted(key for key, _ in raw)
    if actual_keys != expected:
        wanted = ",".join(expected)
        raise ValueError(f"fields must be {wanted}")


def _get(value: Json, key: str) -> Json:
    item = value.get(key)
    if item is None:
        raise ValueError(f"missing {key}")
    return item


def _text(value: Json, key: str) -> str:
    item = _get(value, key)
    text = item.as_str()
    if text is None:
        raise ValueError(f"{key} must be a string")
    return text


def _boolean(value: Json, key: str) -> bool:
    item = _get(value, key)
    if item.kind != "bool" or not isinstance(item.value, bool):
        raise ValueError(f"{key} must be a boolean")
    return item.value


def _integer(value: Json, key: str) -> int:
    item = _get(value, key)
    number = item.as_int()
    if number is None or isinstance(number, bool) or number < 0 or number > _MAX_U64:
        raise ValueError(f"{key} must be unsigned")
    return number


def _optional_text(value: Json) -> str | None:
    if value.kind == "null":
        return None
    if value.kind == "string":
        return value.as_str()
    raise ValueError("expected a string or null")


def _array(value: Json) -> list[Json]:
    items = value.as_array()
    if items is None:
        raise ValueError("expected an array")
    return items


def _string_array(value: Json) -> list[str]:
    out = []
    for item in _array(value):
        text = item.as_str()
        if text is None:
            raise ValueError("expected a string")
        out.append(text)
    return out


def _optional_string_array(value: Json) -> list[str] | None:
    if value.kind == "null":
        return None
    return _string_array(value)
