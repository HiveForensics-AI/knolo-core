from __future__ import annotations

import importlib.util
import json
import struct
import zipfile
from dataclasses import replace
from pathlib import Path

import pytest

from knolo import (
    InvalidPackError,
    QueryOptions,
    __version__,
    mount_pack,
    mount_pack_from_bytes,
    query,
)


FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "simple.knolo"
BUILD_BACKEND_PATH = Path(__file__).resolve().parents[1] / "setuptools" / "build_meta.py"


@pytest.fixture(scope="module")
def fixture_bytes() -> bytes:
    return FIXTURE_PATH.read_bytes()


@pytest.fixture(scope="module")
def fixture_pack(fixture_bytes: bytes):
    return mount_pack_from_bytes(fixture_bytes)


def _load_build_backend():
    spec = importlib.util.spec_from_file_location("knolo_local_build_meta", BUILD_BACKEND_PATH)
    assert spec is not None
    assert spec.loader is not None

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_mounts_from_path_and_bytes(fixture_bytes: bytes):
    pack_from_path = mount_pack(FIXTURE_PATH)
    pack_from_bytes = mount_pack_from_bytes(fixture_bytes)

    assert pack_from_path == pack_from_bytes


def test_preserves_metadata_and_block_fields(fixture_pack):
    assert fixture_pack.meta.version == 3
    assert fixture_pack.meta.stats.docs == 3
    assert fixture_pack.meta.stats.blocks == 3
    assert fixture_pack.meta.stats.terms == 4
    assert fixture_pack.blocks == ("alpha beta", "beta gamma delta", "alpha beta")
    assert fixture_pack.headings == (
        "Alpha Intro",
        "Beta Guide",
        "Alpha Reference",
    )
    assert fixture_pack.doc_ids == ("intro.md", "runtime.md", "other.md")
    assert fixture_pack.namespaces == ("docs.alpha", "docs.beta", "docs.alpha")
    assert fixture_pack.block_token_lens == (2, 3, 2)


def test_query_is_deterministic_and_ranks_by_block_id_tie_breaker(fixture_pack):
    hits = query(fixture_pack, "alpha beta", top_k=5)

    assert [hit.source for hit in hits[:2]] == ["intro.md", "other.md"]
    assert hits[0].score == pytest.approx(hits[1].score)
    assert hits[0].block_id < hits[1].block_id


def test_query_supports_namespace_and_source_filters(fixture_pack):
    namespace_hits = query(fixture_pack, "alpha", namespace="docs.alpha", top_k=5)
    assert [hit.source for hit in namespace_hits] == ["intro.md", "other.md"]

    source_hits = query(fixture_pack, "alpha", source="other.md", top_k=5)
    assert [hit.source for hit in source_hits] == ["other.md"]


def test_blank_query_returns_empty_list(fixture_pack):
    assert query(fixture_pack, "") == []
    assert query(fixture_pack, "   ") == []


def test_top_k_limits_results(fixture_pack):
    hits = query(fixture_pack, "beta", top_k=1)
    assert len(hits) == 1
    assert hits[0].source == "intro.md"


def test_min_score_filters_results(fixture_pack):
    assert query(fixture_pack, "alpha", min_score=10.0) == []


def test_query_options_are_merged_with_explicit_kwargs(fixture_pack):
    options = QueryOptions(top_k=1, namespace="docs.alpha")
    hits = query(fixture_pack, "alpha beta", options, top_k=2)
    assert len(hits) == 2
    assert all(hit.namespace == "docs.alpha" for hit in hits)


def _pyproject_version() -> str:
    section = ""
    text = (BUILD_BACKEND_PATH.parents[1] / "pyproject.toml").read_text(encoding="utf-8")
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("[") and line.endswith("]"):
            section = line
            continue
        if section != "[project]" or "=" not in line:
            continue
        key, value = (part.strip() for part in line.split("=", 1))
        if key == "version":
            return value.strip("\"'")
    raise AssertionError("pyproject.toml [project] has no version")


def test_non_editable_wheel_uses_top_level_package_paths(tmp_path):
    build_meta = _load_build_backend()
    wheel_name = build_meta.build_wheel(tmp_path)
    wheel_path = tmp_path / wheel_name

    assert wheel_path.exists()
    assert _pyproject_version() == __version__
    assert wheel_name == f"knolo-{__version__}-py3-none-any.whl"

    with zipfile.ZipFile(wheel_path) as wheel:
        names = wheel.namelist()
        metadata = wheel.read(f"knolo-{__version__}.dist-info/METADATA").decode()

    assert f"Version: {__version__}\n" in metadata
    assert "knolo/__init__.py" in names
    assert "knolo/errors.py" in names
    assert "knolo/models.py" in names
    assert "knolo/runtime.py" in names
    assert "knolo/v5.py" in names
    assert "knolo/tokenize.py" in names
    assert "knolo/py.typed" in names
    assert not any(name.startswith("src/knolo/") for name in names)


@pytest.mark.parametrize(
    "payload",
    [
        b"not-json-at-all",
        struct.pack("<I", 8) + b"{not js" + b"\x00\x00\x00\x00",
        struct.pack("<I", 2) + b"{}" + struct.pack("<I", 0) + b"" + struct.pack("<I", 0) + struct.pack("<I", 0),
    ],
)
def test_invalid_inputs_raise_invalid_pack_error(payload: bytes):
    with pytest.raises(InvalidPackError):
        mount_pack_from_bytes(payload)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"top_k": 0},
        {"top_k": -1},
        {"min_score": -0.01},
        {"min_score": float("inf")},
    ],
)
def test_invalid_query_options_raise_value_error(fixture_pack, kwargs):
    with pytest.raises(ValueError):
        query(fixture_pack, "alpha", **kwargs)


def _encode_legacy_pack(meta: dict, lexicon: list, postings: list[int], blocks: list) -> bytes:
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


def test_long_position_runs_keep_counts_and_the_next_term():
    postings = [1, 1, *range(1, 514), 0, 2, 1, 0, 0, 2, 2, 2, 0, 0]
    payload = _encode_legacy_pack(
        {"version": 3, "stats": {"docs": 2, "blocks": 2, "terms": 2}},
        [["alpha", 1], ["beta", 2]],
        postings,
        ["alpha " * 513, "alpha beta"],
    )
    pack = mount_pack_from_bytes(memoryview(b"x" + payload)[1:])
    assert pack.postings == tuple(postings)
    hits = query(pack, "alpha")
    assert [hit.block_id for hit in hits] == [0, 1]
    assert hits[0].score > hits[1].score
    assert [hit.block_id for hit in query(pack, "beta")] == [1]


def test_empty_postings_still_leave_the_blocks_section_readable():
    payload = _encode_legacy_pack(
        {"version": 3, "stats": {"docs": 1, "blocks": 1, "terms": 0}},
        [],
        [],
        [""],
    )
    pack = mount_pack_from_bytes(payload)
    assert pack.postings == ()
    assert pack.blocks == ("",)


@pytest.mark.parametrize("term", ["alpha", "beta"])
def test_unterminated_positions_raise_even_for_an_unrequested_term(fixture_pack, term):
    broken = replace(fixture_pack, postings=(fixture_pack.lexicon["alpha"], 1, 1, 2))
    with pytest.raises(InvalidPackError, match="unexpected end of postings stream"):
        query(broken, term)


def test_partial_postings_word_is_a_pack_error():
    payload = _encode_legacy_pack(
        {"version": 3, "stats": {"docs": 0, "blocks": 0, "terms": 0}},
        [],
        [0],
        [],
    )
    through_postings = payload.removesuffix(struct.pack("<I", 2) + b"[]")
    with pytest.raises(InvalidPackError, match="unexpected end of buffer"):
        mount_pack_from_bytes(through_postings[:-1])


def test_rejects_unsupported_legacy_pack_version():
    payload = _encode_legacy_pack(
        {"version": 4, "stats": {"docs": 1, "blocks": 1, "terms": 1}},
        [["alpha", 1]],
        [1, 1, 1, 0, 0],
        ["alpha"],
    )
    with pytest.raises(InvalidPackError, match="meta.version"):
        mount_pack_from_bytes(payload)


def test_rejects_legacy_pack_with_mismatched_block_count():
    payload = _encode_legacy_pack(
        {"version": 3, "stats": {"docs": 1, "blocks": 5, "terms": 1}},
        [["alpha", 1]],
        [1, 1, 1, 0, 0],
        ["alpha"],
    )
    with pytest.raises(InvalidPackError, match="block count"):
        mount_pack_from_bytes(payload)


def test_rejects_legacy_pack_postings_above_safety_limit():
    meta_bytes = json.dumps({"version": 3, "stats": {"docs": 0, "blocks": 0, "terms": 0}}).encode("utf-8")
    lex_bytes = b"[]"
    payload = (
        struct.pack("<I", len(meta_bytes))
        + meta_bytes
        + struct.pack("<I", len(lex_bytes))
        + lex_bytes
        + struct.pack("<I", 128 * 1024 * 1024 + 1)
    )
    with pytest.raises(InvalidPackError, match="postings"):
        mount_pack_from_bytes(payload)
