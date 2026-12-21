from __future__ import annotations

import base64
from dataclasses import replace
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from knolo import KnowledgeObjectV5, mount_knowledge_image_v5, query_knowledge_image_v5
from knolo import v5


FIXTURE = Path(__file__).resolve().parents[3] / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"


class TestV5Joins(TestCase):
    def setUp(self):
        self.image = mount_knowledge_image_v5(base64.b64decode(FIXTURE.read_bytes()))

    def test_filter_join_order_and_limit_preserve_result_root(self):
        objects = (
            KnowledgeObjectV5("filtered", "note", b"other", {"owner": "a b", "rank": 4}),
            KnowledgeObjectV5("orphan", "note", b"match", {"owner": "c", "rank": 3}),
            KnowledgeObjectV5("winner", "note", b"match", {"owner": " A  b ", "rank": 2}),
            KnowledgeObjectV5("runner", "note", b"match", {"owner": "a b", "rank": 1}),
            KnowledgeObjectV5("z", "user", b"", {"name": "a b"}),
            KnowledgeObjectV5("a", "user", b"", {"name": "A B"}),
            KnowledgeObjectV5("skip", "user", b"", {"name": ["a b"]}),
            KnowledgeObjectV5("x", "tag", b"", {"name": "a b"}),
            KnowledgeObjectV5("y", "tag", b"", {"name": "c"}),
        )
        query = (
            "FROM note JOIN * ON meta.owner = meta.name "
            "JOIN user ON meta.owner = meta.name "
            'SEARCH "match" ORDER BY meta.rank DESC LIMIT 1'
        )
        result = query_knowledge_image_v5(replace(self.image, objects=objects), query)
        self.assertEqual(
            [(h.object_id, h.joined_object_ids) for h in result.hits],
            [("winner", ("a", "x", "z"))],
        )
        # Frozen from the original nested-loop evaluator.
        self.assertEqual(
            result.result_root,
            "sha256-f76c75233d785b3548449d3021b4bb27656687b44d1798a92aa4a50813b110d4",
        )
        reversed_image = replace(self.image, objects=objects[::-1])
        self.assertEqual(query_knowledge_image_v5(reversed_image, query), result)

    def test_each_candidate_is_read_once_for_a_shared_join_key(self):
        sources = tuple(KnowledgeObjectV5(f"s{i}", "note", b"", {"ref": 7}) for i in range(64))
        targets = tuple(KnowledgeObjectV5(f"t{i}", "item", b"", {"key": 7}) for i in range(64))
        image = replace(self.image, objects=sources + targets)
        query = "FROM note JOIN item ON meta.ref = meta.key LIMIT 1"
        with patch.object(v5, "_query_field", wraps=v5._query_field) as read:
            result = query_knowledge_image_v5(image, query)
        self.assertEqual(len(result.hits), 1)
        self.assertEqual(result.hits[0].joined_object_ids, tuple(sorted(t.id for t in targets)))
        self.assertLessEqual(sum(c.args[1] == "meta.key" for c in read.call_args_list), len(targets))

    def test_scalar_keys_and_buckets_are_local_to_each_query(self):
        source = KnowledgeObjectV5("s", "note", b"", {"ref": 7})
        target = KnowledgeObjectV5("t", "item", b"", {"key": 7})
        image = replace(self.image, objects=(source, target))
        query = "FROM note JOIN item ON meta.ref = meta.key"
        self.assertEqual(query_knowledge_image_v5(image, query).hits[0].joined_object_ids, ("t",))
        for other in ("7", [7], {"id": 7}):
            changed = replace(image, objects=(replace(source, meta={"ref": other}), target))
            self.assertEqual(query_knowledge_image_v5(changed, query).hits, ())
