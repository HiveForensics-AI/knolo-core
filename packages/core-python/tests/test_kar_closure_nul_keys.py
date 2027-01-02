from knolo.kar_closure import close_frontiers
from knolo.kar_model import AnchorSupplied, Binding, Bounds, Graph, Plan, Relation, WitnessRecord

def test_close_frontiers_uses_tuple_keys_without_nul_delimiter_collisions():
    node_a = "n\x00F_S"
    node_b = "n"
    graph = Graph(
        knowledge_root="sha256-" + "a" * 64,
        producer="test",
        nodes=[node_b, node_a],
        relations=[Relation(id="r1", from_id=node_b, relation="supports", to=node_a)],
        bindings=[
            Binding(id="b1", node_id=node_a, evidence_id="e\x001", requirements=["r"]),
            Binding(id="b2", node_id=node_a, evidence_id="e", requirements=["r"]),
        ],
    )
    plan = Plan(
        anchor=AnchorSupplied(witness=[WitnessRecord(node_id=node_b)]),
        frontier_map=[("supports", "F_S")],
        depth=2,
        cardinality_bound=4,
        coverage_mode="requirements",
        requirements=[("F_S", ["r"]), ("F_O", []), ("F_Q", []), ("F_T", []), ("F_A", [])],
        floors=[("F_S", "1"), ("F_O", "0"), ("F_Q", "0"), ("F_T", "0"), ("F_A", "0")],
        profile="minimum-cover",
        as_of="2026-06-01",
        min_authority=None,
        bounds=Bounds(4, 16, 16, 16, 8, 16, 100),
        lexical=None,
    )
    result = close_frontiers(graph, plan, [node_b])
    assert result is not None
    ev_ids = sorted(w.evidence_id for w in result.witnesses)
    assert ev_ids == ["e", "e\x001"]
