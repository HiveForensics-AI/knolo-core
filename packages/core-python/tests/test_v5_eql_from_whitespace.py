from __future__ import annotations

import base64
from pathlib import Path

import pytest

from knolo import (
    KnowledgeQueryResultV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)


FIXTURE_PATH = Path(__file__).resolve().parents[3] / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"


@pytest.fixture(scope="module")
def image_bytes() -> bytes:
    return base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())


def test_v5_eql_is_detected_after_any_whitespace(image_bytes: bytes):
    # A tab or a line break after FROM must reach the EQL grammar instead of
    # falling through to the lexical helper.
    image = mount_knowledge_image_v5(image_bytes)
    baseline = query_knowledge_image_v5(image, 'FROM metadata SEARCH "hello" LIMIT 10')
    assert isinstance(baseline, KnowledgeQueryResultV5)

    for separator in ("\n", "\t", "\r\n", "  \n\t"):
        result = query_knowledge_image_v5(
            image, f'FROM{separator}metadata SEARCH "hello" LIMIT 10'
        )
        assert isinstance(result, KnowledgeQueryResultV5)
        assert result.plan_root == baseline.plan_root
        assert result.result_root == baseline.result_root
        assert result.hits == baseline.hits


def test_v5_eql_validation_applies_after_a_line_break(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    with pytest.raises(ValueError):
        query_knowledge_image_v5(image, "FROM\nmetadata LIMIT 0")
    with pytest.raises(ValueError):
        query_knowledge_image_v5(image, 'FROM\nmetadata WHERE bytes = "x"')


def test_v5_plain_text_starting_with_from_stays_lexical(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    assert isinstance(query_knowledge_image_v5(image, "fromage hello"), list)
    assert isinstance(query_knowledge_image_v5(image, "from"), list)
