"""Behavior and allocation boundaries of the V5 plain-text query path."""

from __future__ import annotations

import base64
import math
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from knolo import (
    KnowledgeHitV5,
    KnowledgeObjectV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)

FIXTURE = Path(__file__).resolve().parents[3] / "conformance/v5/knowledge-image-v5.fixture.base64"


class V5LexicalTests(unittest.TestCase):
    def setUp(self) -> None:
        image = mount_knowledge_image_v5(base64.b64decode(FIXTURE.read_bytes()))
        self.image = replace(
            image,
            objects=(
                KnowledgeObjectV5("z", "note", b"lime lime", {"n": 1}),
                KnowledgeObjectV5("a", "note", b"lime lime", {"n": 2}),
                KnowledgeObjectV5("b", "note", b"pear peach plum pine", {}),
                KnowledgeObjectV5("c", "note", b"---", {}),
                KnowledgeObjectV5("d", "other", b"lime", {}),
            ),
        )

    def test_nonmatching_documents_affect_idf_and_length_but_empty_and_other_kinds_do_not(self):
        # Three eligible documents, eight tokens. Two contain lime twice.
        idf = math.log(1 + (3 - 2 + 0.5) / (2 + 0.5))
        score = idf * (2 * 2.5) / (2 + 1.5 * (0.25 + 0.75 * (2 / (8 / 3))))
        query = "LIME lime missing"
        hits = query_knowledge_image_v5(self.image, query, kind="note")
        self.assertEqual([hit.object_id for hit in hits], ["a", "z"])
        for hit in hits:
            self.assertAlmostEqual(hit.score, 2 * score)
        cutoff = hits[0].score
        self.assertEqual(query_knowledge_image_v5(self.image, query, kind="note", min_score=cutoff), hits)
        self.assertEqual(
            query_knowledge_image_v5(self.image, query, kind="note", min_score=math.nextafter(cutoff, math.inf)),
            [],
        )

    def test_top_k_materializes_only_the_winners(self):
        with patch("knolo.v5.KnowledgeHitV5", wraps=KnowledgeHitV5) as build_hit:
            hits = query_knowledge_image_v5(self.image, "lime", kind="note", top_k=1)
        self.assertEqual(build_hit.call_count, 1)
        self.assertEqual([(h.object_id, h.text, h.meta) for h in hits], [("a", "lime lime", {"n": 2})])
        self.assertIsNot(hits[0].meta, self.image.objects[1].meta)

    def test_multilingual_terms_and_tied_results_keep_utf8_order(self):
        raw = "دفتر café".encode("utf-8") + b"\xff"
        image = replace(
            self.image,
            objects=tuple(KnowledgeObjectV5(key, "note", raw, {}) for key in ("𐀀", "中", "أ")),
        )
        hits = query_knowledge_image_v5(image, "دفتر CAFÉ", top_k=2)
        self.assertEqual([hit.object_id for hit in hits], ["أ", "中"])
        self.assertEqual(hits[0].text, "دفتر café\ufffd")
        self.assertEqual(query_knowledge_image_v5(image, "absent"), [])
        self.assertEqual(query_knowledge_image_v5(image, "دفتر", kind="other"), [])
