from __future__ import annotations

import pytest

from knolo.tokenize import normalize, tokenize


@pytest.mark.parametrize("bad_input", [b" HELLO ", bytearray(b"abc"), ["alpha", "beta"], ("alpha",), 123, None])
def test_normalize_and_tokenize_reject_non_str_inputs(bad_input):
    with pytest.raises(TypeError, match="str"):
        normalize(bad_input)  # type: ignore[arg-type]
    with pytest.raises(TypeError, match="str"):
        tokenize(bad_input)  # type: ignore[arg-type]


def test_normalize_and_tokenize_valid_strings():
    assert normalize("  Hello World  ") == "hello world"
    assert tokenize("Alpha-123, Beta!") == ["alpha", "123", "beta"]
