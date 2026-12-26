from __future__ import annotations

import time
import unittest

from knolo.jsoncanon import Json
from knolo.kar_model import (
    AnchorRecompute,
    AnchorSupplied,
    WitnessRecord,
    build_indexes,
    member_id_anchors,
    prepare_graph,
    resolve_anchor,
    semantic_root_of,
)


def _knowledge_root() -> str:
    return "sha256-" + ("a" * 64)


def _build_large_graph_json(n: int) -> Json:
    nodes = [Json.object([("id", Json.string(f"n{i:05d}"))]) for i in range(n)]
    relations = [
        Json.object(
            [
                ("id", Json.string(f"r{i:05d}")),
                ("from", Json.string(f"n{i:05d}")),
                ("relation", Json.string("supports")),
                ("to", Json.string(f"n{(i + 1) % n:05d}")),
            ]
        )
        for i in range(n)
    ]
    bindings = [
        Json.object(
            [
                ("id", Json.string(f"b{i:05d}")),
                ("nodeId", Json.string(f"n{i:05d}")),
                ("evidenceId", Json.string(f"ev{i:05d}")),
                ("requirements", Json.array([Json.string(f"req_{i:05d}"), Json.string("req_common")])),
            ]
        )
        for i in range(n)
    ]
    return Json.object(
        [
            ("version", Json.int(1)),
            ("knowledgeRoot", Json.string(_knowledge_root())),
            ("provenance", Json.object([("producer", Json.string("test"))])),
            ("nodes", Json.array(nodes)),
            ("relations", Json.array(relations)),
            ("bindings", Json.array(bindings)),
        ]
    )


class TestKarModelLinear(unittest.TestCase):
    def test_duplicate_ids_and_unknown_refs_rejected(self):
        root = _knowledge_root()

        def make(nodes, relations, bindings):
            return Json.object(
                [
                    ("version", Json.int(1)),
                    ("knowledgeRoot", Json.string(root)),
                    ("provenance", Json.object([("producer", Json.string("p"))])),
                    ("nodes", Json.array(nodes)),
                    ("relations", Json.array(relations)),
                    ("bindings", Json.array(bindings)),
                ]
            )

        n1 = Json.object([("id", Json.string("n1"))])
        n2 = Json.object([("id", Json.string("n2"))])
        r1 = Json.object(
            [
                ("id", Json.string("r1")),
                ("from", Json.string("n1")),
                ("relation", Json.string("rel")),
                ("to", Json.string("n2")),
            ]
        )
        b1 = Json.object(
            [
                ("id", Json.string("b1")),
                ("nodeId", Json.string("n1")),
                ("evidenceId", Json.string("e1")),
                ("requirements", Json.array([Json.string("q1"), Json.string("q2")])),
            ]
        )

        # Duplicate node id
        self.assertIsNone(prepare_graph(make([n1, n1], [], [])))
        # Duplicate relation id
        self.assertIsNone(prepare_graph(make([n1, n2], [r1, r1], [])))
        # Unknown relation endpoint
        bad_rel = Json.object(
            [
                ("id", Json.string("r2")),
                ("from", Json.string("n1")),
                ("relation", Json.string("rel")),
                ("to", Json.string("missing")),
            ]
        )
        self.assertIsNone(prepare_graph(make([n1, n2], [bad_rel], [])))
        # Duplicate binding id
        self.assertIsNone(prepare_graph(make([n1, n2], [], [b1, b1])))
        # Unknown binding node
        bad_bind = Json.object(
            [
                ("id", Json.string("b2")),
                ("nodeId", Json.string("missing")),
                ("evidenceId", Json.string("e1")),
                ("requirements", Json.array([])),
            ]
        )
        self.assertIsNone(prepare_graph(make([n1, n2], [], [bad_bind])))
        # Duplicate requirement in binding
        dup_req = Json.object(
            [
                ("id", Json.string("b3")),
                ("nodeId", Json.string("n1")),
                ("evidenceId", Json.string("e1")),
                ("requirements", Json.array([Json.string("q1"), Json.string("q1")])),
            ]
        )
        self.assertIsNone(prepare_graph(make([n1, n2], [], [dup_req])))

    def test_indexes_preserve_insertion_order_and_utf16_relation_sort(self):
        # U+1F600 (surrogate pair: 0xD83D 0xDE00) sorts BEFORE U+FF00 in UTF-16 code units,
        # opposite of Unicode code-point order.
        root = _knowledge_root()
        raw = Json.object(
            [
                ("version", Json.int(1)),
                ("knowledgeRoot", Json.string(root)),
                ("provenance", Json.object([("producer", Json.string("p"))])),
                (
                    "nodes",
                    Json.array(
                        [
                            Json.object([("id", Json.string("b"))]),
                            Json.object([("id", Json.string("a"))]),
                        ]
                    ),
                ),
                (
                    "relations",
                    Json.array(
                        [
                            Json.object(
                                [
                                    ("id", Json.string("\uff00")),
                                    ("from", Json.string("b")),
                                    ("relation", Json.string("r")),
                                    ("to", Json.string("a")),
                                ]
                            ),
                            Json.object(
                                [
                                    ("id", Json.string("\U0001f600")),
                                    ("from", Json.string("b")),
                                    ("relation", Json.string("r")),
                                    ("to", Json.string("a")),
                                ]
                            ),
                            Json.object(
                                [
                                    ("id", Json.string("r0")),
                                    ("from", Json.string("a")),
                                    ("relation", Json.string("r")),
                                    ("to", Json.string("b")),
                                ]
                            ),
                        ]
                    ),
                ),
                (
                    "bindings",
                    Json.array(
                        [
                            Json.object(
                                [
                                    ("id", Json.string("b2")),
                                    ("nodeId", Json.string("b")),
                                    ("evidenceId", Json.string("e2")),
                                    ("requirements", Json.array([Json.string("q2")])),
                                ]
                            ),
                            Json.object(
                                [
                                    ("id", Json.string("b1")),
                                    ("nodeId", Json.string("a")),
                                    ("evidenceId", Json.string("e1")),
                                    ("requirements", Json.array([Json.string("q1")])),
                                ]
                            ),
                        ]
                    ),
                ),
            ]
        )
        graph = prepare_graph(raw)
        self.assertIsNotNone(graph)
        assert graph is not None
        indexes = build_indexes(graph)
        # Relation keys preserve first-seen order after graph.relations UTF-16 sort (r0 from "a", then emoji/\uff00 from "b").
        self.assertEqual([k for k, _ in indexes.relations_by_from], ["a", "b"])
        self.assertEqual([r.id for r in indexes.relations_by_from[1][1]], ["\U0001f600", "\uff00"])
        self.assertEqual([k for k, _ in indexes.bindings_by_node], ["a", "b"])
        self.assertEqual([k for k, _ in indexes.bindings_by_evidence], ["e1", "e2"])
        self.assertTrue(semantic_root_of(graph).startswith("sha256-"))

    def test_resolve_anchor_and_member_id_anchors(self):
        node_ids = ["\U0001f600", "\uff00", "node_a", "node-2", "ns:item"]
        supplied = AnchorSupplied(
            [
                WitnessRecord("node_a", "t2"),
                WitnessRecord("node_a", "t1"),
                WitnessRecord("\uff00", None),
                WitnessRecord("\U0001f600", None),
            ]
        )
        commitment, rejected = resolve_anchor("", node_ids, supplied)
        self.assertFalse(rejected)
        self.assertEqual(commitment.nodes, ["node_a", "\U0001f600", "\uff00"])
        self.assertEqual([(w.node_id, w.query_term) for w in commitment.witness or []][0:2], [("node_a", "t1"), ("node_a", "t2")])

        _, rejected_missing = resolve_anchor("", node_ids, AnchorSupplied([WitnessRecord("missing", None)]))
        self.assertTrue(rejected_missing)

        found = member_id_anchors("check node_a and ns:item plus node_a and unknown", node_ids)
        self.assertEqual(found, ["node_a", "ns:item"])

        recomputed, rejected_recompute = resolve_anchor(
            "check node-2 and node_a", node_ids, AnchorRecompute("member-id-v1")
        )
        self.assertFalse(rejected_recompute)
        self.assertEqual(recomputed.nodes, ["node-2", "node_a"])

    def test_prepare_and_index_4000_node_graph_scales_linearly(self):
        # 4,000 nodes / relations / bindings runs in ~0.2s linearly vs ~7.6s quadratically.
        n = 4000
        raw = _build_large_graph_json(n)
        t0 = time.perf_counter()
        graph = prepare_graph(raw)
        self.assertIsNotNone(graph)
        assert graph is not None
        indexes = build_indexes(graph)
        query = " ".join(f"n{i:05d}" for i in range(0, n, 2))
        anchors = member_id_anchors(query, indexes.node_ids)
        supplied = AnchorSupplied([WitnessRecord(f"n{i:05d}", None) for i in range(0, n, 2)])
        commitment, rejected = resolve_anchor("", indexes.node_ids, supplied)
        elapsed = time.perf_counter() - t0

        self.assertFalse(rejected)
        self.assertEqual(len(graph.nodes), n)
        self.assertEqual(len(indexes.relations_by_from), n)
        self.assertEqual(len(indexes.bindings_by_node), n)
        self.assertEqual(len(indexes.bindings_by_evidence), n)
        self.assertEqual(len(anchors), n // 2)
        self.assertEqual(len(commitment.nodes), n // 2)
        self.assertLess(elapsed, 1.0, f"expected linear scaling (<1.0s), took {elapsed:.3f}s")


if __name__ == "__main__":
    unittest.main()
