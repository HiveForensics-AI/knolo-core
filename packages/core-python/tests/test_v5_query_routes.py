"""Regression cases for agent text that also looks like V5 EQL."""

import base64
import json
from dataclasses import replace
from pathlib import Path

import pytest

import knolo


@pytest.fixture
def data() -> bytes:
    path = Path(__file__).resolve().parents[3] / "conformance/v5/knowledge-image-v5.fixture.base64"
    return base64.b64decode(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize("text", ["from hello", "FROM hello to world", "  FrOm hello", "from\nhello"])
def test_lexical_route_keeps_from_as_query_text(data, text):
    image = knolo.mount_knowledge_image_v5(data)
    # The shared fixture contains one metadata object with payload b"hello".
    expected = knolo.query_knowledge_image_v5(image, "hello from")
    assert len(expected) == 1
    assert knolo.search_knowledge_image_v5(image, text) == expected
    assert knolo.search_knowledge_image_v5(data, text, kind="note") == []
    assert knolo.search_knowledge_image_v5(image, text, min_score=expected[0].score + 1) == []


def test_same_input_can_request_either_operation(data):
    expression = "FROM metadata"
    # The object's kind is metadata, but that word is absent from its payload.
    assert knolo.search_knowledge_image_v5(data, expression) == []
    result = knolo.execute_knowledge_query_v5(data, expression)
    assert isinstance(result, knolo.KnowledgeQueryResultV5)
    assert len(result.hits) == 1
    assert result == knolo.query_knowledge_image_v5(data, expression)


def test_explicit_eql_uses_parser_and_preserves_fixture_roots(data, tmp_path):
    path = tmp_path / "pack.v5"
    path.write_bytes(data)
    image = knolo.mount_knowledge_image_v5(path)
    expected = knolo.query_knowledge_image_v5(image, 'FROM metadata SEARCH "hello" LIMIT 10')
    golden = json.loads((Path(__file__).resolve().parents[3] / "conformance/v5/query-v1.fixture.json").read_text())
    for source in (image, path, str(path), data, bytearray(data), memoryview(data)):
        actual = knolo.execute_knowledge_query_v5(source, 'FROM\nmetadata SEARCH "hello" LIMIT 10')
        assert actual == expected
        assert actual.state_root == golden["stateRoot"]
        assert actual.plan_root == golden["planRoot"]
        assert actual.result_root == golden["resultRoot"]
        assert [hit.object_id for hit in actual.hits] == golden["objectIds"]
        assert knolo.search_knowledge_image_v5(source, "from hello")[0].object_id == golden["objectIds"][0]


def test_explicit_routes_do_not_fall_back(data):
    with pytest.raises(ValueError, match="FROM"):
        knolo.execute_knowledge_query_v5(data, "hello")
    with pytest.raises(ValueError, match="LIMIT"):
        knolo.execute_knowledge_query_v5(data, "FROM metadata LIMIT 0")
    with pytest.raises(ValueError, match="top_k"):
        knolo.search_knowledge_image_v5(data, "FROM metadata", top_k=0)
    with pytest.raises(ValueError, match="min_score"):
        knolo.search_knowledge_image_v5(data, "FROM metadata", min_score=float("nan"))
    assert knolo.search_knowledge_image_v5(data, "   ") == []


@pytest.mark.parametrize("query", [None, ["hello"], list("hello"), {"hello": True}, b"hello"])
def test_lexical_route_rejects_non_text_even_when_iterable(data, query):
    with pytest.raises(ValueError, match="query must be a string"):
        knolo.search_knowledge_image_v5(data, query)


def test_language_choice_precedes_ranking_and_limits(data):
    # A tied pair in reverse ID order and an unrelated kind with a stronger match.
    image = knolo.mount_knowledge_image_v5(data)
    image = replace(image, objects=(
        knolo.KnowledgeObjectV5("z", "note", b"hello", {}),
        knolo.KnowledgeObjectV5("a", "note", b"hello", {}),
        knolo.KnowledgeObjectV5("first", "other", b"from hello", {}),
    ))
    text = "FROM hello"
    assert knolo.query_knowledge_image_v5(image, text).hits == ()
    assert knolo.search_knowledge_image_v5(image, text, top_k=1)[0].object_id == "first"
    hits = knolo.search_knowledge_image_v5(image, text, kind="note")
    assert [h.object_id for h in hits] == ["a", "z"]
    assert hits[0].score == hits[1].score
    assert knolo.search_knowledge_image_v5(
        image, text, kind="note", min_score=hits[0].score, top_k=1
    ) == hits[:1]


def test_legacy_prefix_does_not_change_for_other_whitespace(data):
    # EQL accepts a tab, but legacy auto-detection requires a literal space.
    text = "FROM\tmetadata"
    assert knolo.query_knowledge_image_v5(data, text) == []
    assert len(knolo.execute_knowledge_query_v5(data, text).hits) == 1
