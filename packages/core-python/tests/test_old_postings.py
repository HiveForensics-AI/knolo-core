from __future__ import annotations

import json
import struct

import pytest

from knolo import mount_pack_from_bytes, query, tokenize

TEXTS = (
    "Cold brew steeps overnight.",
    "Cold milk foams well, warm milk does not.",
    "Rinse the filter with cold water.",
)


def _pack(version: int, raw_positions: bool) -> bytes:
    """Write a pack like the published versions.

    Before pack version 3 block ids are stored as they are, later plus one.
    Versions before 3.2.4 also store positions as they are.
    """
    lexicon: dict[str, int] = {}
    lists: dict[int, dict[int, list[int]]] = {}
    for block_id, text in enumerate(TEXTS):
        for position, word in enumerate(tokenize(text)):
            term_id = lexicon.setdefault(word, len(lexicon) + 1)
            lists.setdefault(term_id, {}).setdefault(block_id, []).append(position)
    postings: list[int] = []
    for term_id, blocks in lists.items():
        postings.append(term_id)
        for block_id, positions in blocks.items():
            postings.append(block_id + 1 if version >= 3 else block_id)
            postings.extend(positions if raw_positions else [p + 1 for p in positions])
            postings.append(0)
        postings.append(0)

    def section(value) -> bytes:
        data = json.dumps(value).encode("utf-8")
        return struct.pack("<I", len(data)) + data

    stats = {"docs": 3, "blocks": 3, "terms": len(lexicon)}
    stored = [{"text": text, "docId": f"doc-{i}"} for i, text in enumerate(TEXTS)]
    return (
        section({"version": version, "stats": stats})
        + section([list(entry) for entry in lexicon.items()])
        + struct.pack(f"<I{len(postings)}I", len(postings), *postings)
        + section(list(TEXTS) if version == 1 else stored)
    )


@pytest.mark.parametrize("version", [1, 2, 3])
def test_finds_every_word_in_packs_written_before_3_2_4(version: int):
    old = mount_pack_from_bytes(_pack(version, raw_positions=True))
    current = mount_pack_from_bytes(_pack(3, raw_positions=False))

    for word in current.lexicon:
        expected = [(hit.block_id, hit.score) for hit in query(current, word)]
        blocks = [i for i, text in enumerate(TEXTS) if word in tokenize(text)]
        assert sorted(block_id for block_id, _ in expected) == blocks
        assert [(hit.block_id, hit.score) for hit in query(old, word)] == expected, word
