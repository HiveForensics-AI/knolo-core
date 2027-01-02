from __future__ import annotations

import pytest

from knolo.errors import KarRunError


def test_kar_run_error_validates_code_and_message() -> None:
    err = KarRunError("KAR_PLAN_INVALID", "plan invalid")
    assert err.code == "KAR_PLAN_INVALID"
    assert str(err) == "plan invalid"

    with pytest.raises(TypeError, match="code must be a string"):
        KarRunError(None, "msg")  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="non-empty"):
        KarRunError("   ", "msg")
    with pytest.raises(TypeError, match="message must be a string"):
        KarRunError("KAR_PLAN_INVALID", 42)  # type: ignore[arg-type]
