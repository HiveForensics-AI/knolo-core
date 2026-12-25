from __future__ import annotations

import hashlib
import importlib.util
import json
import struct
import zipfile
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
V4_FIXTURE_PATH = FIXTURE_PATH.with_name("simple-v4.knolo")
# scripts/regenerate-python-fixture.mjs writes both V4 files with @knolo/core.
V4_EXPECTED = json.loads(
    FIXTURE_PATH.with_name("simple-v4.expected.json").read_text(encoding="utf-8")
)
PUBLIC_PACKS = Path(__file__).resolve().parents[3] / "conformance" / "packs"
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


@pytest.fixture(scope="module")
def v4_bytes() -> bytes:
    return V4_FIXTURE_PATH.read_bytes()


@pytest.fixture(scope="module")
def v4_pack(v4_bytes: bytes):
    return mount_pack_from_bytes(v4_bytes)


def test_v4_pack_mounts_like_typescript(v4_bytes: bytes, v4_pack):
    assert mount_pack(V4_FIXTURE_PATH) == v4_pack
    assert mount_pack(memoryview(bytearray(v4_bytes))) == v4_pack
    stats = v4_pack.meta.stats
    assert v4_pack.meta.version == 4
    assert {
        "docs": stats.docs,
        "blocks": stats.blocks,
        "terms": stats.terms,
        "avgBlockLen": stats.avg_block_len,
    } == V4_EXPECTED["stats"]
    assert list(v4_pack.lexicon.items()) == [tuple(entry) for entry in V4_EXPECTED["lexicon"]]
    assert v4_pack.postings == tuple(V4_EXPECTED["postings"])
    assert v4_pack.blocks == tuple(V4_EXPECTED["blocks"])
    assert v4_pack.headings == tuple(V4_EXPECTED["headings"])
    assert v4_pack.doc_ids == tuple(V4_EXPECTED["docIds"])
    assert v4_pack.namespaces == tuple(V4_EXPECTED["namespaces"])
    assert v4_pack.block_token_lens == tuple(V4_EXPECTED["blockTokenLens"])


@pytest.mark.parametrize("case", V4_EXPECTED["queries"], ids=lambda case: json.dumps(case)[:60])
def test_v4_query_matches_typescript_bm25(v4_pack, case):
    hits = query(
        v4_pack,
        case["q"],
        top_k=case.get("topK", 10),
        namespace=case.get("namespace"),
        source=case.get("source"),
    )
    assert [hit.block_id for hit in hits] == [hit["blockId"] for hit in case["hits"]]
    assert [hit.score for hit in hits] == pytest.approx([hit["score"] for hit in case["hits"]])
    assert all(hit.text == V4_EXPECTED["blocks"][hit.block_id] for hit in hits)


def test_public_v4_vectors_mount_or_fail_closed():
    pack = mount_pack(PUBLIC_PACKS / "verified-v4.knolo")
    assert pack.blocks == ("alpha beta", "beta gamma runtime", "alpha beta")
    for name in ("section-digest.knolo", "truncated.knolo"):
        with pytest.raises(InvalidPackError):
            mount_pack(PUBLIC_PACKS / "corrupted" / name)


def _open_v4(data: bytes) -> list[tuple[dict, bytes]]:
    header_length, _, manifest_length = struct.unpack_from("<3I", data, 12)
    directory = json.loads(data[192 + manifest_length : header_length])
    return [
        (entry, data[entry["offset"] : entry["offset"] + entry["length"]]) for entry in directory
    ]


def _sha256(data: bytes) -> str:
    return "sha256-" + hashlib.sha256(data).hexdigest()


def _seal_v4(sections: list[tuple[dict, bytes]], *, version: int = 4, edit=None) -> bytes:
    """Write a V4 pack with correct digests, so that only the tested change is wrong."""
    manifest = next((payload for entry, payload in sections if entry["name"] == "manifest"), b"{}")
    size = 512 * len(sections)
    header_length = offset = 192 + len(manifest) + size
    directory = []
    for entry, payload in sections:
        place = {"offset": offset, "length": len(payload), "digest": _sha256(payload)}
        directory.append({**entry, **place})
        offset += len(payload)
    if edit is not None:
        edit(directory)
    body = b"".join(payload for _, payload in sections)
    return b"".join(
        [
            struct.pack("<8sHH", b"KNLOV4\0\0", version, 0),
            struct.pack("<5I", header_length, len(directory), len(manifest), size, 0),
            _sha256(manifest).encode().ljust(80, b"\0"),
            _sha256(body).encode().ljust(80, b"\0"),
            manifest,
            json.dumps(directory).encode().ljust(size),
            body,
        ]
    )


def _edit_v4(data: bytes, name: str, change) -> bytes:
    def edited(payload: bytes) -> bytes:
        value = json.loads(payload)
        change(value)
        return json.dumps(value).encode()

    return _seal_v4(
        [
            (entry, edited(payload) if entry["name"] == name else payload)
            for entry, payload in _open_v4(data)
        ]
    )


def test_v4_test_writer_preserves_a_valid_pack(v4_bytes: bytes, v4_pack):
    assert mount_pack_from_bytes(_seal_v4(_open_v4(v4_bytes))) == v4_pack


def test_v4_rejects_one_changed_byte_in_each_part(v4_bytes: bytes):
    header_length, _, manifest_length = struct.unpack_from("<3I", v4_bytes, 12)
    parts = {
        "version": 8,
        "flags": 10,
        "header length": 12,
        "section count": 16,
        "manifest length": 20,
        "directory length": 24,
        "reserved": 28,
        "manifest digest": 40,
        "pack digest": 120,
        "manifest": 192 + manifest_length // 2,
        "directory digest": v4_bytes.index(b"sha256-", 192 + manifest_length) + 10,
        "last header byte": header_length - 1,
    }
    for entry, _ in _open_v4(v4_bytes):
        parts[f"{entry['name']} start"] = entry["offset"]
        parts[f"{entry['name']} end"] = entry["offset"] + entry["length"] - 1
    assert len(parts) == 12 + 2 * 7
    for part, index in parts.items():
        changed = bytearray(v4_bytes)
        changed[index] ^= 1
        with pytest.raises(InvalidPackError):
            mount_pack_from_bytes(changed)
            pytest.fail(part)


def test_v4_changed_byte_never_changes_the_mounted_pack(v4_bytes: bytes, v4_pack):
    # No digest covers the directory text itself. A change there may only touch
    # words that this reader ignores, so the mounted pack has to stay the same.
    header_length, _, manifest_length = struct.unpack_from("<3I", v4_bytes, 12)
    for index in range(len(v4_bytes)):
        changed = bytearray(v4_bytes)
        changed[index] ^= 1
        try:
            pack = mount_pack_from_bytes(changed)
        except InvalidPackError:
            continue
        assert 192 + manifest_length <= index < header_length
        assert pack == v4_pack


def test_v4_rejects_truncated_packs(v4_bytes: bytes):
    header_length = struct.unpack_from("<I", v4_bytes, 12)[0]
    for length in (0, 7, 8, 31, 191, 192, header_length - 1, header_length, len(v4_bytes) - 1):
        with pytest.raises(InvalidPackError):
            mount_pack_from_bytes(v4_bytes[:length])


@pytest.mark.parametrize(
    "name, change, message",
    [
        ("metadata", lambda meta: meta.update(version=3), "version"),
        ("metadata", lambda meta: meta["stats"].update(blocks=5), "chunk count"),
        ("metadata", lambda meta: meta["stats"].update(avgBlockLen="2"), "avgBlockLen"),
        ("metadata", lambda meta: meta["analyzer"].update(id="other/v2"), "analyzer"),
        ("metadata", lambda meta: meta.update(analyzer={"id": "other/v2", "digest": ""}), "analyzer"),
        ("metadata", lambda meta: meta["analyzer"].update(digest="sha256-" + "0" * 64), "analyzer"),
        ("lexicon", lambda terms: terms.append(terms[0]), "lexicon"),
        ("lexicon", lambda terms: terms.append(["other", 1]), "lexicon"),
        ("lexicon", lambda terms: terms.append(["other", 0]), "lexicon"),
        ("chunks", lambda chunks: chunks[0].update(text=None), "chunk"),
        ("chunks", lambda chunks: chunks[0].update(namespace=1), "chunk"),
        ("chunks", lambda chunks: chunks[0].update(len=-1), "chunk"),
    ],
)
def test_v4_rejects_invalid_content_with_valid_digests(v4_bytes: bytes, name, change, message):
    with pytest.raises(InvalidPackError, match=message):
        mount_pack_from_bytes(_edit_v4(v4_bytes, name, change))


def test_v4_rejects_invalid_containers_with_valid_digests(v4_bytes: bytes):
    sections = _open_v4(v4_bytes)
    names = [entry["name"] for entry, _ in sections]

    def overlap(directory: list[dict]) -> None:
        claims = directory[names.index("claims")]
        directory[names.index("semantic")].update(
            {key: claims[key] for key in ("offset", "length", "digest")}
        )

    def past_the_end(directory: list[dict]) -> None:
        directory[-1]["length"] += 1

    def swap_manifest(directory: list[dict]) -> None:
        directory[names.index("manifest")].update(name="spare", required=False)
        directory[-1]["name"] = "manifest"

    other = {"name": "other", "schema": 1, "encoding": "json", "required": True, "capabilities": []}
    cases = [
        ("format version", _seal_v4(sections, version=5)),
        ("overlapping", _seal_v4(sections, edit=overlap)),
        ("duplicate", _seal_v4([*sections, sections[0]])),
        ("missing required", _seal_v4([item for item in sections if item[0]["name"] != "chunks"])),
        ("required V4 section", _seal_v4([*sections, (other, b"")])),
        ("schema", _seal_v4(sections, edit=lambda directory: directory[1].update(schema=2))),
        ("out of bounds", _seal_v4(sections, edit=lambda directory: directory[1].update(offset=0))),
        ("out of bounds", _seal_v4(sections, edit=past_the_end)),
        ("header manifest", _seal_v4([*sections, (other, b"{}")], edit=swap_manifest)),
        (
            "postings",
            _seal_v4(
                [(entry, data + b"\0" if entry["name"] == "postings" else data) for entry, data in sections]
            ),
        ),
    ]
    for message, data in cases:
        with pytest.raises(InvalidPackError, match=message):
            mount_pack_from_bytes(data)


def test_v4_ignores_unknown_optional_sections_and_reads_every_core_analyzer(v4_bytes: bytes, v4_pack):
    optional = {"name": "new", "schema": 9, "encoding": "raw", "required": False, "capabilities": []}
    assert mount_pack_from_bytes(_seal_v4([*_open_v4(v4_bytes), (optional, b"?")])) == v4_pack
    for name, digest in (
        ("code-typescript-v1", "dda90cfe4d93d058b03dc5cbb8bf6fc93ee725a2cc2f499184f4953f07cb32cf"),
        ("multilingual-general-v1", "4c8c1f5e7b713ac48325649e8da18d231527a596cecdabf1baa07e02ab49561c"),
    ):
        analyzer = {"id": f"knolo-analyzer/{name}", "version": 1, "digest": f"sha256-{digest}"}
        data = _edit_v4(v4_bytes, "metadata", lambda meta: meta.update(analyzer=analyzer))
        assert mount_pack_from_bytes(data) == v4_pack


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
    assert "knolo/pack_v4.py" in names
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
