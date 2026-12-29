from __future__ import annotations

import base64
import math
from dataclasses import replace
from pathlib import Path

import pytest

from knolo import (
    KnowledgeObjectV5,
    LexicalIndexV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)


@pytest.fixture
def image():
    fixture = Path(__file__).resolve().parents[3] / "conformance/v5/knowledge-image-v5.fixture.base64"
    return mount_knowledge_image_v5(base64.b64decode(fixture.read_bytes()))


def test_index_accepts_new_questions_without_retokenizing_the_image(image, monkeypatch):
    from knolo import v5

    calls = []
    tokenize = v5.tokenize

    def track(text):
        calls.append(text)
        return tokenize(text)

    questions = ["hello", "missing", "hello hello"]
    expected = [query_knowledge_image_v5(image, q) for q in questions]
    assert expected[0] and not expected[1]
    monkeypatch.setattr(v5, "tokenize", track)
    index = LexicalIndexV5(image)
    assert len(calls) == len(image.objects)
    calls.clear()
    assert [index.search(q) for q in questions] == expected
    assert calls == questions


def test_index_limits_common_terms_on_the_shared_compressed_image():
    fixture = Path(__file__).resolve().parents[3] / "conformance/vqf1/required-object-vqf.fixture.base64"
    image = mount_knowledge_image_v5(base64.b64decode(fixture.read_bytes()))
    index = LexicalIndexV5(image, kind="chunk")
    hits = query_knowledge_image_v5(image, "same content", kind="chunk", top_k=40)
    assert len(hits) > 5
    assert index.search("same content", top_k=5) == hits[:5]


@pytest.mark.parametrize("kind", [None, "note", "guide", "missing"])
def test_index_matches_one_shot_scores_cutoffs_and_order(image, kind):
    catalog = replace(image, objects=(
        KnowledgeObjectV5("é", "note", b"alpha beta beta", {}),
        KnowledgeObjectV5("z", "note", b"alpha beta beta", {}),
        KnowledgeObjectV5("a", "note", b"alpha\xffalpha", {}),
        KnowledgeObjectV5("b", "note", b"an unrelated but longer document", {}),
        KnowledgeObjectV5("c", "note", b"!!", {}),
        KnowledgeObjectV5("d", "guide", "收款 café".encode(), {"lang": "zh"}),
        KnowledgeObjectV5("e", "guide", b"alpha beta", {}),
    ))
    index = LexicalIndexV5(catalog, kind=kind)
    for text in ("beta", "beta alpha beta", "CAFÉ 收款", "absent", "", "  ! "):
        full = query_knowledge_image_v5(catalog, text, kind=kind)
        assert index.search(text) == full
        assert index.search(text, top_k=1) == full[:1]
        if full:
            score = full[0].score
            assert index.search(text, min_score=score) == [hit for hit in full if hit.score == score]
            assert index.search(text, min_score=math.nextafter(score, math.inf)) == []
    if kind == "note":
        assert [hit.object_id for hit in index.search("beta")] == ["z", "é"]


def test_index_is_a_snapshot_and_hits_do_not_share_mutable_metadata(image):
    obj = KnowledgeObjectV5("1", "note", b"from scratch", {"tags": ["original"]})
    index = LexicalIndexV5(replace(image, objects=(obj,)))
    obj.meta["tags"].append("later")
    obj.bytes = b"changed"
    hit = index.search("FROM scratch")[0]
    assert hit.text == "from scratch"
    assert hit.meta == {"tags": ["original"]}
    hit.meta["tags"].clear()
    assert index.search("scratch")[0].meta == {"tags": ["original"]}
    assert index.search("changed") == []


@pytest.mark.parametrize("options", [
    {"top_k": 0}, {"top_k": True}, {"top_k": 1.5},
    {"min_score": -1}, {"min_score": False}, {"min_score": math.nan}, {"min_score": math.inf},
])
def test_index_validates_options_even_for_empty_searches(image, options):
    index = LexicalIndexV5(replace(image, objects=()))
    with pytest.raises(ValueError):
        index.search("", **options)
