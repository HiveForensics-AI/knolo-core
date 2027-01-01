from __future__ import annotations

import base64
from dataclasses import replace
from pathlib import Path

import pytest

from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeObjectV5,
    mount_knowledge_image_v5,
    parse_knowledge_query_v5,
    query_knowledge_image_v5,
)
from knolo.v5 import _cbor_encode, _cbor_length, _digest_bytes


FIXTURE_PATH = (
    Path(__file__).resolve().parents[3]
    / "conformance"
    / "v5"
    / "knowledge-image-v5.fixture.base64"
)


@pytest.fixture(scope="module")
def base_image():
    data = base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())
    return mount_knowledge_image_v5(data)


def _image_with_objects(base_image, specs: list[tuple[str, str, dict]]):
    objs = tuple(
        KnowledgeObjectV5(
            f"sha256-{index:064x}",
            kind,
            text.encode("utf-8"),
            meta,
        )
        for index, (kind, text, meta) in enumerate(specs, start=1)
    )
    return replace(base_image, objects=objs)


def test_eql_where_does_not_conflate_bool_and_int(base_image):
    # Regression for #440: Python bool is a subclass of int, so True == 1 and False == 0.
    image = _image_with_objects(
        base_image,
        [
            ("doc", "bool true", {"published": True, "revision": True}),
            ("doc", "bool false", {"published": False, "revision": False}),
            ("doc", "int one", {"published": 1, "revision": 1}),
            ("doc", "int zero", {"published": 0, "revision": 0}),
        ],
    )
    id_to_text = {obj.id: obj.bytes.decode("utf-8") for obj in image.objects}

    def run(expr: str) -> list[str]:
        return [
            id_to_text[hit.object_id]
            for hit in query_knowledge_image_v5(image, expr).hits
        ]

    assert run("FROM doc WHERE meta.published = 1") == ["int one"]
    assert run("FROM doc WHERE meta.published = 0") == ["int zero"]
    assert run("FROM doc WHERE meta.revision = true") == ["bool true"]
    assert run("FROM doc WHERE meta.revision = false") == ["bool false"]


def test_eql_join_does_not_conflate_bool_and_int_or_missing_keys(base_image):
    image = _image_with_objects(
        base_image,
        [
            ("left", "left bool true", {"flag": True}),
            ("left", "left int one", {"flag": 1}),
            ("left", "left missing", {}),
            ("left", "left null", {"flag": None}),
            ("right", "right int one", {"flag": 1}),
            ("right", "right bool true", {"flag": True}),
            ("right", "right missing", {}),
            ("right", "right null", {"flag": None}),
        ],
    )
    id_to_text = {obj.id: obj.bytes.decode("utf-8") for obj in image.objects}
    result = query_knowledge_image_v5(
        image, "FROM left JOIN right ON meta.flag = meta.flag"
    )
    pairs = {
        id_to_text[hit.object_id]: [id_to_text[jid] for jid in hit.joined_object_ids]
        for hit in result.hits
    }
    assert pairs == {
        "left bool true": ["right bool true"],
        "left int one": ["right int one"],
        "left null": ["right null"],
    }


def test_eql_order_by_separates_bool_from_int_and_keeps_missing_keys_last(base_image):
    image = _image_with_objects(
        base_image,
        [
            ("note", "int-1", {"val": 1}),
            ("note", "bool-true", {"val": True}),
            ("note", "int-0", {"val": 0}),
            ("note", "bool-false", {"val": False}),
            ("note", "explicit-null", {"val": None}),
            ("note", "missing-key", {}),
        ],
    )
    id_to_text = {obj.id: obj.bytes.decode("utf-8") for obj in image.objects}

    asc = [
        id_to_text[hit.object_id]
        for hit in query_knowledge_image_v5(image, "FROM note ORDER BY meta.val ASC").hits
    ]
    desc = [
        id_to_text[hit.object_id]
        for hit in query_knowledge_image_v5(image, "FROM note ORDER BY meta.val DESC").hits
    ]
    # KIP-0018 scalarKey cross-type order: boolean:false < boolean:true < null: < number:0 < number:1,
    # and missing keys MUST sort last in both ASC and DESC.
    assert asc == [
        "bool-false",
        "bool-true",
        "explicit-null",
        "int-0",
        "int-1",
        "missing-key",
    ]
    assert desc == [
        "int-1",
        "int-0",
        "explicit-null",
        "bool-true",
        "bool-false",
        "missing-key",
    ]


def test_eql_where_null_does_not_match_missing_metadata_key(base_image):
    image = _image_with_objects(
        base_image,
        [
            ("note", "explicit-null", {"tag": None}),
            ("note", "missing-tag", {}),
            ("note", "present-tag", {"tag": "v1"}),
        ],
    )
    id_to_text = {obj.id: obj.bytes.decode("utf-8") for obj in image.objects}
    hits = [
        id_to_text[hit.object_id]
        for hit in query_knowledge_image_v5(image, "FROM note WHERE meta.tag = null").hits
    ]
    assert hits == ["explicit-null"]


def test_eql_parser_rejects_empty_meta_field_and_non_ascii_tokens():
    for bad_query in [
        "FROM * WHERE meta. = 1",
        "FROM * ORDER BY meta. ASC",
        "FROM * JOIN * ON meta. = id",
        "FROM * LIMIT \u0663",
        "FROM * LIMIT \u00b2",
        "FROM * WHERE meta.rank = \u0663",
        "FROM * WHERE meta.rank = \u00b2",
        "FROM * WHERE meta.\u03c0 = 1",
        "FROM * WHERE meta.rank = " + ("9" * 5000),
        "FROM * LIMIT " + ("9" * 5000),
        "FROM * WHERE meta.rank = " + ("0" * 5000) + "1",
        "FROM * LIMIT " + ("0" * 5000) + "1",
    ]:
        with pytest.raises(ValueError):
            parse_knowledge_query_v5(bad_query)


def test_query_knowledge_image_v5_validates_query_kind_min_score_and_tab_eql(base_image):
    with pytest.raises(ValueError):
        query_knowledge_image_v5(base_image, None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        query_knowledge_image_v5(base_image, 123)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        query_knowledge_image_v5(base_image, "hello", kind=123)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        query_knowledge_image_v5(base_image, "hello", min_score=10**400)

    # Tab or newline after FROM still routes to EQL rather than lexical search.
    res_tab = query_knowledge_image_v5(base_image, 'FROM\tmetadata SEARCH "hello" LIMIT 10')
    assert len(res_tab.hits) == 1
    res_nl = query_knowledge_image_v5(base_image, 'FROM\nmetadata SEARCH "hello" LIMIT 10')
    assert len(res_nl.hits) == 1


def test_digest_bytes_and_cbor_encode_enforce_canonical_bounds():
    # Uppercase hex digests are non-canonical and must fail closed.
    with pytest.raises(InvalidKnowledgeImageError):
        _digest_bytes("sha256-" + "A" * 64)
    with pytest.raises(InvalidKnowledgeImageError):
        _digest_bytes("sha256-" + ("00 " * 21) + "0")

    # 64-bit CBOR range bounds fail cleanly with InvalidKnowledgeImageError, not OverflowError.
    with pytest.raises(InvalidKnowledgeImageError):
        _cbor_encode(1 << 64)
    with pytest.raises(InvalidKnowledgeImageError):
        _cbor_encode(-(1 << 64) - 1)
    with pytest.raises(InvalidKnowledgeImageError):
        _cbor_length(0, 1 << 64)
    with pytest.raises(InvalidKnowledgeImageError):
        _cbor_length(0, -1)

    # Lone UTF-16 surrogates, non-str dict keys, and cyclic structures fail with InvalidKnowledgeImageError.
    with pytest.raises(InvalidKnowledgeImageError):
        _cbor_encode("\ud800")
    with pytest.raises(InvalidKnowledgeImageError):
        _cbor_encode({1: "non-string-key"})
    cyclic: list = []
    cyclic.append(cyclic)
    with pytest.raises(InvalidKnowledgeImageError, match="nesting"):
        _cbor_encode(cyclic)
