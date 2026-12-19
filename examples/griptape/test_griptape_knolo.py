"""Offline deterministic smoke tests for the Griptape Knolo V5 tool adapter."""

from __future__ import annotations

import base64
import json
from pathlib import Path

import pytest

from knolo_tool import ErrorArtifact, KnoloV5Tool, TextArtifact

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PATH = REPO_ROOT / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"


@pytest.fixture(scope="module")
def fixture_bytes() -> bytes:
    return base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())


def test_verify_image_matches_pinned_state_root(fixture_bytes: bytes):
    tool = KnoloV5Tool(fixture_bytes, expected_state_root=EXPECTED_STATE_ROOT)
    artifact = tool.verify_image()
    assert isinstance(artifact, TextArtifact)
    payload = json.loads(artifact.value)
    assert payload["valid"] is True
    assert payload["pinMatched"] is True
    assert payload["stateRoot"] == EXPECTED_STATE_ROOT


def test_query_eql_and_get_object_round_trip(fixture_bytes: bytes):
    tool = KnoloV5Tool(fixture_bytes, expected_state_root=EXPECTED_STATE_ROOT)
    eql_artifact = tool.query_eql({"values": {"expression": "FROM metadata LIMIT 5"}})
    assert isinstance(eql_artifact, TextArtifact)
    eql = json.loads(eql_artifact.value)
    assert eql["stateRoot"] == EXPECTED_STATE_ROOT
    assert eql["planRoot"].startswith("sha256-")
    assert eql["resultRoot"].startswith("sha256-")
    assert len(eql["hits"]) == 1

    object_id = eql["hits"][0]["objectId"]
    obj_artifact = tool.get_object({"values": {"object_id": object_id}})
    assert isinstance(obj_artifact, TextArtifact)
    obj = json.loads(obj_artifact.value)
    assert obj["objectId"] == object_id
    assert obj["kind"] == "metadata"
    assert obj["stateRoot"] == EXPECTED_STATE_ROOT


def test_fails_closed_on_wrong_pin_or_tampered_bytes(fixture_bytes: bytes):
    wrong_pin = "sha256-" + ("0" * 64)
    wrong_tool = KnoloV5Tool(fixture_bytes, expected_state_root=wrong_pin)
    err = wrong_tool.verify_image()
    assert isinstance(err, ErrorArtifact)
    assert "pin mismatch" in err.value.lower()

    tampered = bytearray(fixture_bytes)
    tampered[-1] ^= 0xFF
    tampered_tool = KnoloV5Tool(bytes(tampered), expected_state_root=EXPECTED_STATE_ROOT)
    tampered_err = tampered_tool.query_eql({"values": {"expression": "FROM * LIMIT 5"}})
    assert isinstance(tampered_err, ErrorArtifact)


def test_rejects_non_eql_in_query_eql_and_missing_object(fixture_bytes: bytes):
    tool = KnoloV5Tool(fixture_bytes, expected_state_root=EXPECTED_STATE_ROOT)
    bad_eql = tool.query_eql({"values": {"expression": "not an eql query"}})
    assert isinstance(bad_eql, ErrorArtifact)

    missing = tool.get_object({"values": {"object_id": "sha256-" + ("f" * 64)}})
    assert isinstance(missing, ErrorArtifact)
    assert "not found" in missing.value.lower()
