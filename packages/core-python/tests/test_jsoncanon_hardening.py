import pytest
from knolo.jsoncanon import Json, JsonError, canonicalize, parse_json, stringify

def test_parse_json_rejects_excessive_nesting_depth():
    deep = "[" * 200 + "]" * 200
    with pytest.raises(JsonError, match="depth"):
        parse_json(deep)

def test_parse_json_rejects_non_string_negative_zero_and_lone_surrogates():
    with pytest.raises(JsonError):
        parse_json(None)  # type: ignore[arg-type]
    for bad in ("-0", "-0.0", "-0e0", '"\ud800"'):
        with pytest.raises(JsonError):
            parse_json(bad)
    with pytest.raises(JsonError):
        canonicalize({"a": 1})  # type: ignore[arg-type]
    with pytest.raises(JsonError):
        stringify({"a": 1})  # type: ignore[arg-type]
    assert canonicalize(parse_json('{"b":1,"a":0}')) == '{"a":0,"b":1}'
