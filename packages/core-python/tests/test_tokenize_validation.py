from __future__ import annotations

import pytest

from knolo.tokenize import normalize, tokenize


def test_normalize_and_tokenize_reject_non_strings() -> None:
    for bad in (None, 123, b"alpha", ["alpha"], {"text": "alpha"}):
        with pytest.raises(TypeError, match="string"):
            normalize(bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError, match="string"):
            tokenize(bad)  # type: ignore[arg-type]


def test_normalize_and_tokenize_valid_text() -> None:
    assert normalize("  Alpha Beta  ") == "alpha beta"
    assert tokenize("Alpha-123, Beta!") == ["alpha", "123", "beta"]
