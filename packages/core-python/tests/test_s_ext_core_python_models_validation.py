from __future__ import annotations

import math
import pytest

from knolo.models import (
    Hit,
    KnowledgeHitV5,
    PackMeta,
    PackStats,
    QueryOptions,
)


def test_query_options_rejects_booleans_non_positive_top_k_non_finite_min_score_and_bytes_filters() -> None:
    opts = QueryOptions(top_k=5, min_score=0.25, namespace=["docs.alpha"], source="a.md")
    assert opts.top_k == 5
    assert opts.min_score == 0.25

    for bad_top_k in (True, False, 0, -1, 1.5, "5"):
        with pytest.raises(ValueError, match="top_k"):
            QueryOptions(top_k=bad_top_k)  # type: ignore[arg-type]

    for bad_min_score in (True, False, math.nan, math.inf, -math.inf, -0.0, 10**400, "0.0"):
        with pytest.raises(ValueError, match="min_score"):
            QueryOptions(min_score=bad_min_score)  # type: ignore[arg-type]

    for bad_filter in (b"docs", bytearray(b"docs"), memoryview(b"docs"), range(0), range(2), 123, ["ok", 42]):
        with pytest.raises(ValueError, match="namespace"):
            QueryOptions(namespace=bad_filter)  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="source"):
            QueryOptions(source=bad_filter)  # type: ignore[arg-type]


def test_pack_stats_meta_and_hits_reject_booleans_negative_counts_and_non_finite_scores() -> None:
    stats = PackStats(docs=1, blocks=2, terms=3, avg_block_len=4.5)
    meta = PackMeta(version=4, stats=stats)
    assert meta.version == 4

    with pytest.raises(ValueError, match="docs"):
        PackStats(docs=True, blocks=1, terms=1)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="blocks"):
        PackStats(docs=1, blocks=-1, terms=1)
    with pytest.raises(ValueError, match="terms"):
        PackStats(docs=1, blocks=1, terms=-2)
    for bad_avg in (True, -0.1, -0.0, math.nan, math.inf, 10**400):
        with pytest.raises(ValueError, match="avg_block_len"):
            PackStats(docs=1, blocks=1, terms=1, avg_block_len=bad_avg)  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="version"):
        PackMeta(version=True, stats=stats)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="version"):
        PackMeta(version=0, stats=stats)
    with pytest.raises(ValueError, match="stats"):
        PackMeta(version=4, stats="invalid")  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="block_id"):
        Hit(block_id=False, score=1.0, text="x")  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="block_id"):
        Hit(block_id=-1, score=1.0, text="x")
    for bad_score in (math.nan, math.inf, -math.inf, -0.0, 10**400, True):
        with pytest.raises(ValueError, match="score"):
            Hit(block_id=0, score=bad_score, text="x")  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="score"):
            KnowledgeHitV5(object_id="sha256-a", kind="chunk", score=bad_score, text="x", meta={})  # type: ignore[arg-type]
