"""Legacy pack JSON sections fail closed with InvalidPackError."""

from __future__ import annotations

import json
import struct

import pytest

from knolo import InvalidPackError, mount_pack_from_bytes

META = {"version": 3, "stats": {"docs": 1, "blocks": 1, "terms": 1}}
LEXICON = [["alpha", 1]]
BLOCKS = ["alpha beta"]


def _section(raw: bytes) -> bytes:
    return struct.pack("<I", len(raw)) + raw


def _pack(meta: bytes, lexicon: bytes, blocks: bytes) -> bytes:
    return _section(meta) + _section(lexicon) + struct.pack("<I", 0) + _section(blocks)


def _json(value: object) -> bytes:
    return json.dumps(value).encode("utf-8")


def test_well_formed_sections_still_mount() -> None:
    pack = mount_pack_from_bytes(_pack(_json(META), _json(LEXICON), _json(BLOCKS)))
    assert pack.blocks == ("alpha beta",)
    assert pack.lexicon == {"alpha": 1}


@pytest.mark.parametrize("section", ["meta", "lexicon", "blocks"])
def test_deeply_nested_section_is_an_invalid_pack(section: str) -> None:
    nested = b"[" * 100_000 + b"]" * 100_000
    sections = {"meta": _json(META), "lexicon": _json(LEXICON), "blocks": _json(BLOCKS)}
    sections[section] = nested
    with pytest.raises(InvalidPackError, match=f"{section} section is not valid JSON"):
        mount_pack_from_bytes(_pack(sections["meta"], sections["lexicon"], sections["blocks"]))


def test_oversized_integer_literal_is_an_invalid_pack() -> None:
    meta = b'{"version":' + b"1" * 5000 + b',"stats":{"docs":1,"blocks":1,"terms":1}}'
    with pytest.raises(InvalidPackError):
        mount_pack_from_bytes(_pack(meta, _json(LEXICON), _json(BLOCKS)))


@pytest.mark.parametrize("token", ["NaN", "Infinity", "-Infinity"])
def test_non_json_number_constants_are_rejected(token: str) -> None:
    meta = _json({"version": 3, "stats": {"docs": 1, "blocks": 2, "terms": 1}})
    blocks = b'["alpha beta", ' + token.encode() + b"]"
    with pytest.raises(InvalidPackError, match="blocks section is not valid JSON"):
        mount_pack_from_bytes(_pack(meta, _json(LEXICON), blocks))
    block_len = b'[{"text": "alpha beta", "len": ' + token.encode() + b"}]"
    with pytest.raises(InvalidPackError, match="blocks section is not valid JSON"):
        mount_pack_from_bytes(_pack(_json(META), _json(LEXICON), block_len))
