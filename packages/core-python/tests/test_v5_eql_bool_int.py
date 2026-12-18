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


def test_v5_eql_keeps_booleans_and_integers_apart(image_bytes: bytes):
    # bool is a subclass of int in Python, but the query literals keep the two
    # apart like @knolo/core does: true != 1 and false != 0, in WHERE and in
    # JOIN.
    metas = [
        {"name": "a", "published": True, "count": 2},
        {"name": "b", "published": False, "count": 1},
        {"name": "c", "published": False, "count": 0},
    ]
    image = replace(
        mount_knowledge_image_v5(image_bytes),
        objects=tuple(
            KnowledgeObjectV5(f"sha256-{index:064x}", "note", meta["name"].encode("utf-8"), meta)
            for index, meta in enumerate(metas, start=1)
        ),
    )
    names = {obj.id: obj.meta["name"] for obj in image.objects}

    def run(expression: str) -> list[str]:
        return [names[hit.object_id] for hit in query_knowledge_image_v5(image, expression).hits]

    assert run("FROM note WHERE meta.published = true") == ["a"]
    assert run("FROM note WHERE meta.published = 1") == []
    assert run("FROM note WHERE meta.count = true") == []
    assert run("FROM note WHERE meta.count = 1") == ["b"]
    assert query_knowledge_image_v5(
        image, "FROM note JOIN note ON meta.published = meta.count"
    ).hits == ()
