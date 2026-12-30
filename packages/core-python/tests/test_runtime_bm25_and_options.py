from __future__ import annotations

import json
import struct
import pytest

from knolo import PackStats, QueryOptions, mount_pack_from_bytes, query


def _encode_v3_pack(postings: list[int], blocks: list[str]) -> bytes:
    meta = {"version": 3, "stats": {"docs": len(blocks), "blocks": len(blocks), "terms": 1}}
    lexicon = [["alpha", 1]]
    meta_bytes = json.dumps(meta).encode("utf-8")
    lex_bytes = json.dumps(lexicon).encode("utf-8")
    blocks_bytes = json.dumps(blocks).encode("utf-8")
    post_bytes = b"".join(struct.pack("<I", value) for value in postings)
    return (
        struct.pack("<I", len(meta_bytes))
        + meta_bytes
        + struct.pack("<I", len(lex_bytes))
        + lex_bytes
        + struct.pack("<I", len(postings))
        + post_bytes
        + struct.pack("<I", len(blocks_bytes))
        + blocks_bytes
    )


def test_scan_postings_ignores_out_of_range_and_duplicate_block_ids_for_bm25_df() -> None:
    # Baseline valid pack: 1 block, 1 posting for block 0 (encoded as 1 in V3).
    clean_pack = mount_pack_from_bytes(_encode_v3_pack([1, 1, 1, 0, 0], ["alpha"]))
    clean_hits = query(clean_pack, "alpha")
    assert len(clean_hits) == 1
    assert clean_hits[0].block_id == 0
    assert clean_hits[0].score > 0.0

    # Pack with 2 out-of-range block_ids (encoded 99, 100) alongside valid block 0.
    oob_pack = mount_pack_from_bytes(
        _encode_v3_pack([1, 1, 1, 0, 99, 1, 0, 100, 1, 0, 0], ["alpha"])
    )
    oob_hits = query(oob_pack, "alpha")
    assert len(oob_hits) == 1
    assert oob_hits[0].block_id == 0
    assert oob_hits[0].score == pytest.approx(clean_hits[0].score)

    # Pack with duplicate postings for block 0 (same list and repeated term_id run).
    dup_pack = mount_pack_from_bytes(
        _encode_v3_pack([1, 1, 1, 0, 1, 2, 0, 0, 1, 1, 3, 0, 0], ["alpha"])
    )
    dup_hits = query(dup_pack, "alpha")
    assert len(dup_hits) == 1
    assert dup_hits[0].block_id == 0
    assert dup_hits[0].score > 0.0


def test_query_validates_options_type_query_type_neg_zero_overflow_and_bytes_filters() -> None:
    pack = mount_pack_from_bytes(_encode_v3_pack([1, 1, 1, 0, 0], ["alpha"]))

    for bad_options in (
        {"top_k": 5},
        123,
        "opts",
        PackStats(docs=1, blocks=1, terms=1),
    ):
        with pytest.raises(TypeError, match="QueryOptions"):
            query(pack, "alpha", options=bad_options)  # type: ignore[arg-type]

    with pytest.raises(TypeError, match="Pack"):
        query({}, "alpha")  # type: ignore[arg-type]

    for bad_q in (None, 123, b"alpha"):
        with pytest.raises(TypeError, match="str"):
            query(pack, bad_q)  # type: ignore[arg-type]

    for bad_min in (-0.0, 10**400, float("nan"), float("inf"), True):
        with pytest.raises(ValueError, match="min_score"):
            query(pack, "alpha", min_score=bad_min)  # type: ignore[arg-type]

    for bad_filter in (b"", b"ns", bytearray(b"ns"), memoryview(b"ns"), range(0)):
        with pytest.raises(ValueError, match="filters"):
            query(pack, "alpha", namespace=bad_filter)  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="filters"):
            query(pack, "", namespace=bad_filter)  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="filters"):
            query(pack, "alpha", source=bad_filter)  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="filters"):
            query(pack, "", source=bad_filter)  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="min_score"):
        query(pack, "alpha", options=QueryOptions(min_score=-0.0))
    with pytest.raises(ValueError, match="top_k"):
        query(pack, "alpha", options=QueryOptions(top_k=True))  # type: ignore[arg-type]

    assert len(query(pack, "alpha", options=QueryOptions(top_k=5, min_score=0.0))) == 1
