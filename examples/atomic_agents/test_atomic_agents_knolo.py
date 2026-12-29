"""Offline deterministic smoke tests for the Atomic Agents Knolo V5 tool."""

from __future__ import annotations

import base64
from pathlib import Path

import pytest

from knolo_tool import KnoloQueryInputSchema, KnoloV5AtomicTool, KnoloV5ToolConfig

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PATH = REPO_ROOT / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"


@pytest.fixture(scope="module")
def fixture_bytes() -> bytes:
    return base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())


def test_verify_mode_succeeds_with_matching_pin(fixture_bytes: bytes):
    tool = KnoloV5AtomicTool(KnoloV5ToolConfig(fixture_bytes, EXPECTED_STATE_ROOT))
    out = tool.run(KnoloQueryInputSchema(mode="verify"))
    assert out.ok is True
    assert out.state_root == EXPECTED_STATE_ROOT
    assert out.error is None


def test_eql_and_get_modes_return_verified_objects(fixture_bytes: bytes):
    tool = KnoloV5AtomicTool(KnoloV5ToolConfig(fixture_bytes, EXPECTED_STATE_ROOT))
    eql = tool.run(KnoloQueryInputSchema(mode="eql", query="FROM metadata LIMIT 5"))
    assert eql.ok is True
    assert eql.state_root == EXPECTED_STATE_ROOT
    assert eql.plan_root and eql.plan_root.startswith("sha256-")
    assert eql.result_root and eql.result_root.startswith("sha256-")
    assert len(eql.hits) == 1

    obj_id = eql.hits[0]["objectId"]
    fetched = tool.run(KnoloQueryInputSchema(mode="get", object_id=obj_id))
    assert fetched.ok is True
    assert fetched.hits[0]["objectId"] == obj_id
    assert fetched.hits[0]["kind"] == "metadata"


def test_pin_mismatch_and_tampered_bytes_fail_closed(fixture_bytes: bytes):
    bad_pin = "sha256-" + ("0" * 64)
    wrong_tool = KnoloV5AtomicTool(KnoloV5ToolConfig(fixture_bytes, bad_pin))
    res = wrong_tool.run(KnoloQueryInputSchema(mode="verify"))
    assert res.ok is False
    assert res.error and "pin mismatch" in res.error.lower()

    tampered = bytearray(fixture_bytes)
    tampered[-1] ^= 0xFF
    tampered_tool = KnoloV5AtomicTool(KnoloV5ToolConfig(bytes(tampered), EXPECTED_STATE_ROOT))
    res2 = tampered_tool.run(KnoloQueryInputSchema(mode="eql", query="FROM * LIMIT 5"))
    assert res2.ok is False
    assert res2.error is not None


def test_invalid_mode_and_missing_object_fail_cleanly(fixture_bytes: bytes):
    tool = KnoloV5AtomicTool(KnoloV5ToolConfig(fixture_bytes, EXPECTED_STATE_ROOT))
    bad_mode = tool.run(KnoloQueryInputSchema(mode="delete"))
    assert bad_mode.ok is False
    assert bad_mode.error and "unsupported mode" in bad_mode.error.lower()

    missing = tool.run(KnoloQueryInputSchema(mode="get", object_id="sha256-" + ("f" * 64)))
    assert missing.ok is False
    assert missing.error and "not found" in missing.error.lower()
