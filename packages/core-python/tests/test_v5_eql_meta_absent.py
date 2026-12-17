from __future__ import annotations

import base64
from dataclasses import replace
from pathlib import Path

import pytest

from knolo import KnowledgeObjectV5, mount_knowledge_image_v5, query_knowledge_image_v5

FIXTURE_PATH = (
    Path(__file__).resolve().parents[3] / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
)


@pytest.fixture(scope="module")
def image_bytes() -> bytes:
    return base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())


def test_v5_eql_treats_missing_meta_key_as_absent_not_null(image_bytes: bytes):
    # A key that was never stored must behave like @knolo/core's undefined:
    # it sorts after every scalar, never matches (even = null), and never
    # joins. A stored null is a real scalar and still matches = null.
    metas = [
        {"name": "a", "priority": 2},
        {"name": "b", "priority": 1},
        {"name": "c"},
        {"name": "d", "owner": None},
    ]
    image = replace(
        mount_knowledge_image_v5(image_bytes),
        objects=tuple(
            KnowledgeObjectV5(f"sha256-{index:064x}", "task", meta["name"].encode("utf-8"), meta)
            for index, meta in enumerate(metas, start=1)
        ),
    )
    names = {obj.id: obj.meta["name"] for obj in image.objects}

    def run(expression: str) -> list[str]:
        return [names[hit.object_id] for hit in query_knowledge_image_v5(image, expression).hits]

    assert run("FROM task ORDER BY meta.priority") == ["b", "a", "c", "d"]
    assert run("FROM task WHERE meta.missing = null") == []
    assert run("FROM task WHERE meta.owner = null") == ["d"]
    result = query_knowledge_image_v5(image, "FROM task JOIN task ON meta.missing = meta.missing")
    assert result.hits == ()
