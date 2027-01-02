from __future__ import annotations

import pytest

from knolo.jsoncanon import JsonError, canonicalize, parse_json


def test_parse_json_rejects_excessive_nesting_depth() -> None:
    nested_array = "[" * 300 + "]" * 300
    with pytest.raises(JsonError, match="depth"):
        parse_json(nested_array)
    nested_obj = '{"a":' * 300 + "1" + "}" * 300
    with pytest.raises(JsonError, match="depth"):
        parse_json(nested_obj)


def test_parse_json_rejects_non_string_input() -> None:
    with pytest.raises(JsonError, match="string"):
        parse_json(None)  # type: ignore[arg-type]
    assert canonicalize(parse_json('{"b":1,"a":2}')) == '{"a":2,"b":1}'
