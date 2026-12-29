import pytest

from knolo.jsoncanon import Json, JsonError, canonicalize, digest_json, parse_json, stringify


def test_parse_and_serialize_enforce_depth_and_cycle_limits() -> None:
    deep_arrays = "[" * 200 + "]" * 200
    with pytest.raises(JsonError, match="depth"):
        parse_json(deep_arrays)

    deep_objects = '{"a":' * 200 + "1" + "}" * 200
    with pytest.raises(JsonError, match="depth"):
        parse_json(deep_objects)

    cyclic = Json.array([])
    cyclic.value.append(cyclic)  # type: ignore[union-attr]
    with pytest.raises(JsonError, match="circular"):
        canonicalize(cyclic)
    with pytest.raises(JsonError, match="circular"):
        stringify(cyclic)


def test_unknown_kind_raises_json_error_instead_of_infinite_recursion() -> None:
    bogus = Json("bogus", 123)
    with pytest.raises(JsonError, match="invalid JSON kind"):
        canonicalize(bogus)
    with pytest.raises(JsonError, match="invalid JSON kind"):
        stringify(bogus)


def test_raw_surrogates_and_invalid_constructors_rejected() -> None:
    with pytest.raises(JsonError, match="surrogate"):
        parse_json('"\ud800"')
    with pytest.raises(JsonError, match="surrogate"):
        Json.string("bad\udfff")
    with pytest.raises(JsonError, match="surrogate"):
        canonicalize(Json("string", "bad\ud800"))

    with pytest.raises(JsonError, match="string"):
        parse_json(123)  # type: ignore[arg-type]
    with pytest.raises(JsonError, match="integer"):
        Json.int(True)
    with pytest.raises(JsonError, match="bool"):
        Json.bool(1)  # type: ignore[arg-type]

    dup_obj = Json.object([("a", Json.int(1)), ("a", Json.int(2))])
    with pytest.raises(JsonError, match="duplicate"):
        canonicalize(dup_obj)

    valid = parse_json('{"b": 1, "a": "ok"}')
    assert canonicalize(valid) == '{"a":"ok","b":1}'
    assert digest_json(valid).startswith("sha256-")
