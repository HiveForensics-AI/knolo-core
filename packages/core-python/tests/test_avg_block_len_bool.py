from __future__ import annotations

from dataclasses import replace
from pathlib import Path

import pytest

from knolo import mount_pack_from_bytes
from knolo.runtime import _resolve_avg_block_len

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "simple.knolo"


def _with_avg(avg):
    pack = mount_pack_from_bytes(FIXTURE_PATH.read_bytes())
    stats = replace(pack.meta.stats, avg_block_len=avg)
    return pack, replace(pack, meta=replace(pack.meta, stats=stats))


def test_avg_block_len_rejects_bool_and_accepts_positive_numbers():
    base, _ = _with_avg(None)
    fallback = _resolve_avg_block_len(base)
    assert fallback != 1.0

    _, bool_pack = _with_avg(True)
    assert _resolve_avg_block_len(bool_pack) == fallback

    for value in (7, 2.5):
        _, p = _with_avg(value)
        assert _resolve_avg_block_len(p) == float(value)
