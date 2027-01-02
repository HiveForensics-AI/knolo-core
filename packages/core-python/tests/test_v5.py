from __future__ import annotations

import base64
import hashlib
import json
import struct
from dataclasses import replace
from pathlib import Path

import pytest

from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeObjectV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)


FIXTURE_PATH = Path(__file__).resolve().parents[3] / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"
EXPECTED_COMMIT_DIGEST = "sha256-7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177"
VQF_FIXTURE_PATH = Path(__file__).resolve().parents[3] / "conformance" / "vqf1" / "optional-query-index.fixture.base64"
REQUIRED_VQF_FIXTURE_PATH = Path(__file__).resolve().parents[3] / "conformance" / "vqf1" / "required-object-vqf.fixture.base64"
VQF_MANIFEST_PATH = Path(__file__).resolve().parents[3] / "conformance" / "vqf1" / "manifest.json"


@pytest.fixture(scope="module")
def image_bytes() -> bytes:
    return base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())


def test_mounts_and_verifies_shared_v5_image(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    verification = verify_knowledge_image_v5(image_bytes)

    assert image.state_root == EXPECTED_STATE_ROOT
    assert image.commit_digest == EXPECTED_COMMIT_DIGEST
    assert image.active_superblock == "A"
    assert len(image.objects) == 1
    assert image.objects[0].kind == "metadata"
    assert verification.valid is True
    assert verification.state_root == image.state_root
    assert verification.commit_digest == image.commit_digest


def test_mounts_frozen_vqf_optional_index_fixture():
    image = mount_knowledge_image_v5(base64.b64decode(VQF_FIXTURE_PATH.read_text(encoding="utf-8").strip()))
    assert image.state_root == "sha256-979904b0ce8920b8c12717a92cdd3f777b901c34f682e4023290241089bc694a"
    assert image.commit_digest == "sha256-7e7d49d8b1f69c378e3dfcc1ad013f67b8b3dc69e5b98c801ded964733582d22"
    assert len(image.segments) == 4


def test_required_vqf_object_fixture_mounts_with_python_decoder():
    data = base64.b64decode(REQUIRED_VQF_FIXTURE_PATH.read_text(encoding="utf-8").strip())
    manifest = json.loads(VQF_MANIFEST_PATH.read_text(encoding="utf-8"))
    image = mount_knowledge_image_v5(data)
    assert len(data) == manifest["physicalBytes"]
    assert "sha256-" + hashlib.sha256(data).hexdigest() == manifest["physicalDigest"]
    assert image.state_root == manifest["stateRoot"]
    assert image.commit_digest == manifest["commitDigest"]
    assert len(image.objects) == manifest["objectCount"]
    assert [
        {"kind": segment["kind"], "flags": segment["flags"], "digest": segment["digest"]}
        for segment in image.segments
    ] == manifest["segments"]


def test_required_vqf_event_fixture_mounts_with_python_decoder():
    manifest = json.loads(VQF_MANIFEST_PATH.read_text(encoding="utf-8"))["eventFixture"]
    path = VQF_MANIFEST_PATH.parent / manifest["fixture"]
    data = base64.b64decode(path.read_text(encoding="utf-8").strip())
    image = mount_knowledge_image_v5(data)
    assert len(data) == manifest["physicalBytes"]
    assert "sha256-" + hashlib.sha256(data).hexdigest() == manifest["physicalDigest"]
    assert image.state_root == manifest["stateRoot"]
    assert image.commit_digest == manifest["commitDigest"]
    assert len(image.objects) == manifest["objectCount"]
    assert len(image.events) == manifest["eventCount"]
    assert [
        {"kind": segment["kind"], "flags": segment["flags"], "digest": segment["digest"]}
        for segment in image.segments
    ] == manifest["segments"]


def test_eql_hits_lead_to_the_objects_and_their_text(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    (hit,) = query_knowledge_image_v5(image, 'FROM metadata SEARCH "hello"').hits

    assert image.get_object(hit.object_id) is image.objects[0]
    assert image.get_object(hit.object_id).text == "hello"
    with pytest.raises(KeyError):
        image.get_object("sha256-" + "0" * 64)
    assert KnowledgeObjectV5("a", "source", b"caf\xc3\xa9 \xff", {}).text == "café \ufffd"


def test_repr_of_an_image_leaves_out_its_content(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    assert repr(image) == (
        f"KnowledgeImageV5(state_root='{EXPECTED_STATE_ROOT}', "
        f"commit_digest='{EXPECTED_COMMIT_DIGEST}', active_superblock='A')"
    )
    assert repr(image.objects[0]) == (
        f"KnowledgeObjectV5(id='{image.objects[0].id}', kind='metadata', meta={{'version': 1}})"
    )
    assert image == mount_knowledge_image_v5(image_bytes)


def test_v5_query_is_deterministic_over_utf8_objects(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    result = query_knowledge_image_v5(image, 'FROM metadata SEARCH "hello" LIMIT 10')

    assert result.plan_root == "sha256-832b843bb24c188ec60f54689a2e6c3af7c4c8c1121c3c8fa782a89b06db5d11"
    assert result.result_root == "sha256-577f70602232871a16191a9648ddac3a8788f9508898ddad2f6a287efb489f9b"
    assert len(result.hits) == 1
    assert result.hits[0].object_id == image.objects[0].id
    assert result.hits[0].kind == "metadata"
    assert query_knowledge_image_v5(image, 'FROM metadata SEARCH "missing" LIMIT 10').hits == ()


def test_v5_lexical_hits_have_independent_nested_metadata(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    source = replace(
        image.objects[0],
        meta={"tags": ["original"], "details": {"pages": [{"number": 1}]}},
    )
    image = replace(image, objects=(source,))
    first = query_knowledge_image_v5(image, "hello")[0]
    second = query_knowledge_image_v5(image, "hello")[0]

    # Applications can enrich a returned result without altering the mounted
    # object or any earlier/future query result.
    first.meta["tags"].append("reviewed")
    first.meta["details"]["pages"][0]["number"] = 2
    expected = {"tags": ["original"], "details": {"pages": [{"number": 1}]}}
    assert source.meta == expected
    assert second.meta == expected
    assert query_knowledge_image_v5(image, "hello")[0].meta == expected


def test_v5_eql_boolean_and_null_literals_are_case_insensitive(image_bytes: bytes):
    metas = [
        {"name": "enabled", "flag": True},
        {"name": "disabled", "flag": False},
        {"name": "unset", "flag": None},
    ]
    image = replace(
        mount_knowledge_image_v5(image_bytes),
        objects=tuple(
            KnowledgeObjectV5(f"sha256-{index:064x}", "note", meta["name"].encode("utf-8"), meta)
            for index, meta in enumerate(metas, start=1)
        ),
    )
    names = {obj.id: obj.meta["name"] for obj in image.objects}
    for upper, lower, expected in [
        ("TRUE", "true", "enabled"),
        ("FALSE", "false", "disabled"),
        ("NULL", "null", "unset"),
    ]:
        upper_result = query_knowledge_image_v5(image, f"FROM note WHERE meta.flag = {upper}")
        lower_result = query_knowledge_image_v5(image, f"FROM note WHERE meta.flag = {lower}")
        assert upper_result.plan == lower_result.plan
        assert upper_result.plan_root == lower_result.plan_root
        assert upper_result.result_root == lower_result.result_root
        assert [names[hit.object_id] for hit in upper_result.hits] == [expected]


def test_v5_eql_order_by_keeps_missing_values_last_in_both_directions(image_bytes: bytes):
    # KIP-0018: missing values sort after present values. A list or map is not
    # a scalar, so it counts as missing for ORDER BY in ASC and in DESC.
    metas = [
        {"name": "one", "rank": 1},
        {"name": "two", "rank": 2},
        {"name": "list", "rank": ["x"]},
        {"name": "map", "rank": {"value": 3}},
    ]
    image = replace(
        mount_knowledge_image_v5(image_bytes),
        objects=tuple(
            KnowledgeObjectV5(f"sha256-{index:064x}", "note", meta["name"].encode("utf-8"), meta)
            for index, meta in enumerate(metas, start=1)
        ),
    )
    names = {obj.id: obj.meta["name"] for obj in image.objects}

    def run(expression: str) -> list[str]:
        return [names[hit.object_id] for hit in query_knowledge_image_v5(image, expression).hits]

    assert run("FROM note ORDER BY meta.rank ASC") == ["one", "two", "list", "map"]
    assert run("FROM note ORDER BY meta.rank DESC") == ["two", "one", "list", "map"]
    assert run("FROM note ORDER BY meta.rank DESC LIMIT 1") == ["two"]


def test_v5_eql_treats_a_missing_meta_key_as_missing_not_null(image_bytes: bytes):
    # @knolo/core sorts objects without the ORDER BY key last and never lets a
    # missing key match null or join with another missing key.
    metas = [
        {"name": "a", "priority": 2},
        {"name": "b", "priority": 1},
        {"name": "c"},
        {"name": "d", "owner": None},
    ]
    image = replace(
        mount_knowledge_image_v5(image_bytes),
        objects=tuple(
            KnowledgeObjectV5(f"sha256-{index:064x}", "task", meta["name"].encode("utf-8"), meta)
            for index, meta in enumerate(metas, start=1)
        ),
    )
    names = {obj.id: obj.meta["name"] for obj in image.objects}

    def run(expression: str) -> list[str]:
        return [names[hit.object_id] for hit in query_knowledge_image_v5(image, expression).hits]

    assert run("FROM task ORDER BY meta.priority") == ["b", "a", "c", "d"]
    assert run("FROM task ORDER BY meta.priority LIMIT 1") == ["b"]
    assert run("FROM task ORDER BY meta.priority DESC") == ["a", "b", "c", "d"]
    assert run("FROM task ORDER BY meta.owner") == ["d", "a", "b", "c"]
    assert run("FROM task WHERE meta.owner = null") == ["d"]
    assert run("FROM task WHERE meta.missing = null") == []
    assert run("FROM task JOIN task ON meta.missing = meta.missing") == []


def test_v5_eql_does_not_match_booleans_against_integers(image_bytes: bytes):
    # Python treats True == 1 and False == 0, but EQL scalars are typed like
    # @knolo/core: a boolean literal never matches an integer value.
    metas = [
        {"name": "a", "published": True, "count": 2},
        {"name": "b", "published": False, "count": 1},
        {"name": "c", "published": False, "count": 0},
    ]
    image = replace(
        mount_knowledge_image_v5(image_bytes),
        objects=tuple(
            KnowledgeObjectV5(f"sha256-{index:064x}", "note", meta["name"].encode("utf-8"), meta)
            for index, meta in enumerate(metas, start=1)
        ),
    )
    names = {obj.id: obj.meta["name"] for obj in image.objects}

    def run(expression: str) -> list[str]:
        return [names[hit.object_id] for hit in query_knowledge_image_v5(image, expression).hits]

    assert run("FROM note WHERE meta.published = true") == ["a"]
    assert run("FROM note WHERE meta.count = 1") == ["b"]
    assert run("FROM note WHERE meta.published = 1") == []
    assert run("FROM note WHERE meta.published = 0") == []
    assert run("FROM note WHERE meta.count = true") == []
    assert run("FROM note WHERE meta.count = false") == []
    assert run("FROM note JOIN note ON meta.published = meta.count") == []


@pytest.mark.parametrize("mutator", [lambda data: data[:-1], lambda data: data[:32] + bytes([data[32] ^ 1]) + data[33:]])
def test_v5_verification_fails_closed_on_truncation_or_corruption(image_bytes: bytes, mutator):
    with pytest.raises(InvalidKnowledgeImageError):
        mount_knowledge_image_v5(mutator(image_bytes))


def test_v5_query_rejects_invalid_bounds(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    with pytest.raises(ValueError):
        query_knowledge_image_v5(image, "FROM metadata LIMIT 0")
    with pytest.raises(ValueError):
        query_knowledge_image_v5(image, "FROM metadata WHERE bytes = \"x\"")


def test_v5_rejects_unsupported_required_segment_flags(image_bytes: bytes):
    image = mount_knowledge_image_v5(image_bytes)
    corrupted = bytearray(image_bytes)
    object_segment = next(segment for segment in image.segments if segment["kind"] == 1)
    corrupted[object_segment["offset"] + 6] |= 1
    with pytest.raises(InvalidKnowledgeImageError, match="flags|envelope"):
        mount_knowledge_image_v5(corrupted)


def _vuf(value: int) -> bytes:
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        out.append(byte | (0x80 if value else 0))
        if not value:
            return bytes(out)


def _read_vuf(data: bytes, offset: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        byte = data[offset]
        offset += 1
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value, offset
        shift += 7


def _rewrite_vqf_body(image: bytes, kind: int, edit) -> bytes:
    """Edit the physical VQF body of segment `kind`, repairing the envelope digest, lengths and commit pointer."""
    offset = 16 + 128 * 2
    while offset < len(image):
        (length,) = struct.unpack_from("<Q", image, offset + 8)
        if image[offset + 4] == kind:
            envelope = bytearray(image[offset + 48 : offset + 48 + 56])
            body = edit(image[offset + 48 + 56 : offset + 48 + length])
            struct.pack_into("<Q", envelope, 16, len(body))
            envelope[24:56] = hashlib.sha256(b"knolo:vqf-physical:v1\0" + body).digest()
            header = bytearray(image[offset : offset + 48])
            struct.pack_into("<Q", header, 8, 56 + len(body))
            out = bytearray(image[:offset] + bytes(header) + bytes(envelope) + body + image[offset + 48 + length :])
            delta = len(body) - (length - 56)
            (commit_offset,) = struct.unpack_from("<Q", out, 16 + 16)
            if delta and commit_offset > offset:
                struct.pack_into("<Q", out, 16 + 16, commit_offset + delta)
                out[16 + 96 : 16 + 128] = hashlib.sha256(b"knolo:superblock:v1\0" + bytes(out[16 : 16 + 96])).digest()
            return bytes(out)
        offset += 48 + length
    raise AssertionError(f"segment {kind} not found")


def _set_body_byte(index: int, value: int):
    return lambda body: body[:index] + bytes([value]) + body[index + 1 :]


def _duplicate_last_table_entry(which: str):
    def edit(body: bytes) -> bytes:
        digest_length, cursor = _read_vuf(body, 2)
        digest_table = body[cursor : cursor + digest_length]
        cursor += digest_length
        string_length, cursor = _read_vuf(body, cursor)
        string_table = body[cursor : cursor + string_length]
        rest = body[cursor + string_length :]
        if which == "digest":
            count, start = _read_vuf(digest_table, 0)
            digest_table = _vuf(count + 1) + digest_table[start:] + digest_table[-32:]
        else:
            count, cursor = _read_vuf(string_table, 0)
            start = cursor
            for _ in range(count):
                size, value_start = _read_vuf(string_table, cursor)
                last = string_table[cursor : value_start + size]
                cursor = value_start + size
            string_table = _vuf(count + 1) + string_table[start:] + last
        return body[:2] + _vuf(len(digest_table)) + digest_table + _vuf(len(string_table)) + string_table + rest

    return edit


def _event_vqf_fixture() -> bytes:
    manifest = json.loads(VQF_MANIFEST_PATH.read_text(encoding="utf-8"))["eventFixture"]
    return base64.b64decode((VQF_MANIFEST_PATH.parent / manifest["fixture"]).read_text(encoding="utf-8").strip())


def test_vqf_body_rewrite_helper_preserves_a_valid_image():
    data = base64.b64decode(REQUIRED_VQF_FIXTURE_PATH.read_text(encoding="utf-8").strip())
    assert _rewrite_vqf_body(data, 1, lambda body: body) == data
    event_data = _event_vqf_fixture()
    assert _rewrite_vqf_body(event_data, 2, lambda body: body) == event_data


@pytest.mark.parametrize(
    ("kind", "edit", "message"),
    [
        (1, _set_body_byte(0, 2), "object codec version"),
        (1, _set_body_byte(0, 255), "object codec version"),
        (1, _set_body_byte(1, 0x81), "object codec flags"),
        (1, _duplicate_last_table_entry("digest"), "digest table is not strictly sorted"),
        (1, _duplicate_last_table_entry("string"), "invalid VQF string table"),
        (2, _set_body_byte(0, 2), "event codec version"),
        (2, _set_body_byte(1, 1), "event codec flags"),
        (2, _duplicate_last_table_entry("digest"), "digest table is not strictly sorted"),
    ],
)
def test_vqf_reader_rejects_codec_headers_and_tables_that_core_and_rust_reject(kind, edit, message):
    source = (
        base64.b64decode(REQUIRED_VQF_FIXTURE_PATH.read_text(encoding="utf-8").strip())
        if kind == 1
        else _event_vqf_fixture()
    )
    with pytest.raises(InvalidKnowledgeImageError, match=message):
        mount_knowledge_image_v5(_rewrite_vqf_body(source, kind, edit))


def test_vqf_reader_rejects_source_span_byte_mode_without_flag():
    from knolo.v5 import _cbor_encode, _decode_vqf_object_envelope, _digest_domain

    object_id = _digest_domain("object", _cbor_encode({"kind": "chunk", "bytes": b"ab", "meta": {}}))
    digest_bytes = bytes.fromhex(object_id.removeprefix("sha256-"))
    logical = _cbor_encode([{"bytes": b"ab", "id": object_id, "kind": "chunk", "meta": {}}])
    digest_table = _vuf(1) + digest_bytes
    string_table = _vuf(1) + _vuf(5) + b"chunk"
    blobs = _vuf(1) + _vuf(4) + b"abcd"
    meta_cbor = b"\xa0"
    objects = (
        _vuf(1)
        + _vuf(0)
        + bytes([1]) + _vuf(0)
        + bytes([1])
        + _vuf(0)
        + _vuf(0)
        + _vuf(2)
        + _vuf(len(meta_cbor)) + meta_cbor
        + _vuf(len(meta_cbor)) + meta_cbor
    )
    tail = (
        _vuf(len(digest_table)) + digest_table
        + _vuf(len(string_table)) + string_table
        + blobs
        + objects
    )

    def make_envelope(flags: int) -> bytes:
        body = bytes([1, flags]) + tail
        return (
            b"VQF1"
            + struct.pack("<BBHQQ", 1, 1, 0, len(logical), len(body))
            + hashlib.sha256(b"knolo:vqf-physical:v1\0" + body).digest()
            + body
        )

    assert _decode_vqf_object_envelope(make_envelope(1)) == logical
    with pytest.raises(InvalidKnowledgeImageError, match="invalid VQF object byte mode"):
        _decode_vqf_object_envelope(make_envelope(0))


def _segment_digest(payload: bytes) -> bytes:
    return hashlib.sha256(b"knolo:segment:v1\x00" + payload).digest()


def _append_optional(image: bytes, kind: int, payload: bytes) -> bytes:
    header = bytearray(48)
    header[0:4] = b"KSEG"
    header[4] = kind
    header[5] = 1
    struct.pack_into("<Q", header, 8, len(payload))
    header[16:48] = _segment_digest(payload)
    return image + bytes(header) + payload


def test_old_reader_skips_kind_129_when_required_segments_are_ordinary(image_bytes: bytes):
    original = mount_knowledge_image_v5(image_bytes)
    extended = _append_optional(image_bytes, 129, b"vqf-query-index-skip-test")
    image = mount_knowledge_image_v5(extended)
    assert image.state_root == original.state_root
    assert image.segments[-1]["kind"] == 129
    assert image.segments[-1]["flags"] == 0


def test_old_reader_rejects_flagged_required_segment_with_changed_payload(image_bytes: bytes):
    mutated = bytearray(image_bytes)
    offset = 16 + 128 * 2
    struct.pack_into("<H", mutated, offset + 6, 1)
    mutated[offset + 48] ^= 1
    with pytest.raises(InvalidKnowledgeImageError):
        mount_knowledge_image_v5(bytes(mutated))


def _image_with_object_payload(image_bytes: bytes, object_payload: bytes, object_root: str) -> bytes:
    from knolo.v5 import _cbor_encode, _digest_domain

    def segment(kind: int, payload: bytes) -> bytes:
        header = bytearray(48)
        header[0:4] = b"KSEG"
        header[4] = kind
        header[5] = 1
        struct.pack_into("<Q", header, 8, len(payload))
        header[16:48] = _segment_digest(payload)
        return bytes(header) + payload

    original = mount_knowledge_image_v5(image_bytes)
    event_segment = next(item for item in original.segments if item["kind"] == 2)
    event_payload = image_bytes[event_segment["offset"] + 48 : event_segment["offset"] + event_segment["length"]]
    commit = {
        **original.commit,
        "objectRoot": object_root,
        "objectSegmentDigest": "sha256-" + _segment_digest(object_payload).hex(),
    }
    commit_payload = _cbor_encode(commit)
    body = segment(1, object_payload) + segment(2, event_payload)
    commit_offset = 16 + 128 * 2 + len(body)
    commit_digest = _digest_domain("commit", commit_payload)
    state_root = _digest_domain("state", bytes.fromhex(commit_digest[7:]))
    superblock = bytearray(128)
    superblock[0:8] = b"KNLOSB1\x00"
    struct.pack_into("<QQQ", superblock, 8, 1, commit_offset, 48 + len(commit_payload))
    superblock[32:64] = bytes.fromhex(commit_digest[7:])
    superblock[64:96] = bytes.fromhex(state_root[7:])
    superblock[96:128] = bytes.fromhex(_digest_domain("superblock", bytes(superblock[:96]))[7:])
    return image_bytes[:16] + bytes(superblock) + bytes(128) + body + segment(3, commit_payload)


def _image_with_nested_meta(image_bytes: bytes, depth: int) -> bytes:
    from knolo.v5 import _cbor_encode, _digest_domain

    value: object = None
    for _ in range(depth):
        value = [value]
    meta = {"nested": value}
    body = {"kind": "note", "bytes": b"nested", "meta": meta}
    object_id = _digest_domain("object", _cbor_encode(body))
    payload = _cbor_encode([{"id": object_id, **body}])
    return _image_with_object_payload(image_bytes, payload, _digest_domain("object-root", _cbor_encode([object_id])))


def test_v5_cbor_nesting_is_capped_at_32_like_core_and_rust(image_bytes: bytes):
    # The object list, the object map and the meta map take three levels, so
    # 29 nested arrays in meta reach depth 32 and 30 reach depth 33.
    at_limit = mount_knowledge_image_v5(_image_with_nested_meta(image_bytes, 29))
    assert at_limit.objects[0].kind == "note"
    with pytest.raises(InvalidKnowledgeImageError, match="nesting"):
        mount_knowledge_image_v5(_image_with_nested_meta(image_bytes, 30))
    # A long chain of one-element arrays fails closed instead of raising
    # RecursionError.
    deep = b"\x81" * 100_000 + b"\xf6"
    with pytest.raises(InvalidKnowledgeImageError, match="nesting"):
        mount_knowledge_image_v5(_image_with_object_payload(image_bytes, deep, "sha256-" + "0" * 64))
