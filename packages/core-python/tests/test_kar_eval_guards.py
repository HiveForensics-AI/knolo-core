from __future__ import annotations

import pytest

from knolo.jsoncanon import Json
from knolo.kar_eval import BoundInputs, certificate_json, evaluate_bound, status_code


def test_kar_eval_guards_malformed_inputs() -> None:
    with pytest.raises(TypeError, match="BoundInputs"):
        evaluate_bound(None)  # type: ignore[arg-type]

    with pytest.raises(TypeError, match="query must be a string"):
        evaluate_bound(
            BoundInputs(
                image_input=Json.null(),
                graph_input=Json.null(),
                query=123,  # type: ignore[arg-type]
                plan_input=Json.null(),
            )
        )

    with pytest.raises(TypeError, match="Json instances"):
        evaluate_bound(
            BoundInputs(
                image_input={},  # type: ignore[arg-type]
                graph_input=Json.null(),
                query="q",
                plan_input=Json.null(),
            )
        )

    with pytest.raises(TypeError, match="KarResult"):
        certificate_json(None)  # type: ignore[arg-type]

    assert status_code("PLAN_INVALID") == "KAR_PLAN_INVALID"
    assert status_code(None) is None  # type: ignore[arg-type]
    assert status_code(["PLAN_INVALID"]) is None  # type: ignore[arg-type]
