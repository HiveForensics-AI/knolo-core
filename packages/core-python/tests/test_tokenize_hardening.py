import pytest
from knolo.tokenize import normalize, tokenize

def test_normalize_and_tokenize_reject_non_str():
    for bad in (None, 123, b"abc", ["a", "b"]):
        with pytest.raises(TypeError):
            normalize(bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            tokenize(bad)  # type: ignore[arg-type]
    assert normalize("  Hello  ") == "hello"
    assert tokenize("Hello, World! 42") == ["hello", "world", "42"]
