import pytest

from knolo.v5 import parse_knowledge_query_v5


def test_rejects_empty_meta_field_key_like_core_and_rust() -> None:
    for expr in [
        'FROM chunk WHERE meta. = "x"',
        "FROM chunk ORDER BY meta.",
        "FROM chunk JOIN chunk ON meta. = meta.doc_id",
        "FROM chunk JOIN chunk ON meta.doc_id = meta.",
    ]:
        with pytest.raises(ValueError, match="Unsupported V5 EQL"):
            parse_knowledge_query_v5(expr)


def test_rejects_non_ascii_digits_and_identifiers_like_core_and_rust() -> None:
    for expr in [
        "FROM chunk LIMIT \u0661\u0660",
        "FROM chunk LIMIT \u00b2",
        "FROM chunk WHERE meta.a = \u0661",
        "FROM chunk WHERE meta.a = -\u0661",
        "FROM chunk WHERE meta.a = \u00b2",
        "FROM chunk WHERE meta.\u00e9 = 1",
    ]:
        with pytest.raises(ValueError, match="Invalid V5 EQL token"):
            parse_knowledge_query_v5(expr)


def test_preserves_valid_ascii_eql_and_negative_zero() -> None:
    plan = parse_knowledge_query_v5(
        'FROM chunk WHERE meta.doc_id = "alpha-1" AND meta.score = -0 ORDER BY meta.rank DESC LIMIT 25'
    )
    assert plan["kind"] == "chunk"
    assert plan["limit"] == 25
    assert plan["orderBy"] == {"field": "meta.rank", "direction": "desc"}
    assert plan["filters"] == [
        {"field": "meta.doc_id", "op": "=", "value": "alpha-1"},
        {"field": "meta.score", "op": "=", "value": 0},
    ]
