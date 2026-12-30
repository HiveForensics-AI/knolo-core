from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from knolo import (
    ReceiptBundleError,
    cite_receipt_bundle_v1,
    parse_receipt_bundle_json,
    verify_receipt_bundle_v1,
)

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "receipt-bundle"
EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))
IMAGE = (FIXTURES / "image.v5").read_bytes()
OTHER_IMAGE = (FIXTURES / "other.v5").read_bytes()
CASES = sorted(EXPECTED["cases"])
VALID = [name for name in CASES if EXPECTED["cases"][name]["image"]["ok"]]
INVALID = [name for name in CASES if not EXPECTED["cases"][name]["image"]["ok"]]


def load(name: str) -> tuple[bytes, dict]:
    raw = (FIXTURES / name).read_bytes()
    return raw, parse_receipt_bundle_json(raw)


def test_fixture_set_has_valid_and_invalid_bundles():
    assert len(VALID) >= 12
    assert len(INVALID) >= 7


@pytest.mark.parametrize("name", CASES)
@pytest.mark.parametrize("image_label", ["image", "other"])
def test_verify_matches_typescript_core(name: str, image_label: str):
    """Reports and error messages must equal @knolo/core verifyKnoloReceiptBundleV1."""
    expected = EXPECTED["cases"][name][image_label]
    image = IMAGE if image_label == "image" else OTHER_IMAGE
    _, bundle = load(name)
    if expected["ok"]:
        assert verify_receipt_bundle_v1(bundle, image).to_dict() == expected["report"]
    else:
        with pytest.raises(ReceiptBundleError) as caught:
            verify_receipt_bundle_v1(bundle, image)
        assert str(caught.value) == expected["error"]


@pytest.mark.parametrize("name", VALID)
def test_cite_matches_cli_receipt_cite(name: str):
    raw, _ = load(name)
    cited = cite_receipt_bundle_v1(raw, IMAGE)
    assert cited.answer == EXPECTED["cases"][name]["cite"]
    assert cited.report.to_dict() == EXPECTED["cases"][name]["image"]["report"]


@pytest.mark.parametrize("name", INVALID)
def test_cite_returns_nothing_when_verification_fails(name: str):
    raw, _ = load(name)
    with pytest.raises(ReceiptBundleError):
        cite_receipt_bundle_v1(raw, IMAGE)


def test_image_can_be_a_path():
    _, bundle = load("eql-search.json")
    assert verify_receipt_bundle_v1(bundle, FIXTURES / "image.v5").ok
    assert verify_receipt_bundle_v1(bundle, str(FIXTURES / "image.v5")).ok


def test_redacted_bundle_reports_redacted_caller():
    _, bundle = load("redacted-text.json")
    report = verify_receipt_bundle_v1(bundle, IMAGE)
    assert report.redacted_caller is True
    assert "caller" not in bundle["receipt"]
    assert "recordDigest" not in bundle["receipt"]


def test_evidence_bundle_does_not_claim_tool_replay():
    _, bundle = load("evidence.json")
    report = verify_receipt_bundle_v1(bundle, IMAGE).to_dict()
    assert report["integrity"] == "record-and-pins"
    assert report["toolReplayed"] is False
    assert "decision" not in report


@pytest.mark.parametrize(
    "raw, message",
    [
        (b"{not json", "Receipt bundle JSON is invalid."),
        (b"\xff\xfe{}", "Receipt bundle is not valid UTF-8."),
        (b'{"a": NaN}', "Receipt bundle JSON is invalid."),
        (b"[]", "Receipt bundle must be an object."),
        (b"null", "Receipt bundle must be an object."),
    ],
)
def test_parse_rejects_malformed_input(raw: bytes, message: str):
    with pytest.raises(ReceiptBundleError) as caught:
        bundle = parse_receipt_bundle_json(raw)
        verify_receipt_bundle_v1(bundle, IMAGE)
    assert str(caught.value) == message


def test_parse_accepts_a_leading_bom_and_duplicate_keys_like_json_parse():
    raw = (FIXTURES / "eql-search.json").read_bytes()
    assert parse_receipt_bundle_json(b"\xef\xbb\xbf" + raw) == parse_receipt_bundle_json(raw)
    assert parse_receipt_bundle_json('{"a": 1, "a": 2}') == {"a": 2}


def test_bundle_must_be_an_object_and_image_must_be_bytes_or_path():
    with pytest.raises(ReceiptBundleError, match="Receipt bundle must be an object."):
        verify_receipt_bundle_v1([], IMAGE)
    _, bundle = load("eql-search.json")
    with pytest.raises(ReceiptBundleError, match="image must be bytes or a file path"):
        verify_receipt_bundle_v1(bundle, 42)


def test_unsafe_json_integers_are_rejected():
    # Python reads these exactly; JSON.parse would round them, so the two
    # verifiers would digest different records. Reject instead of diverging.
    with pytest.raises(ReceiptBundleError, match="safe integers"):
        parse_receipt_bundle_json('{"a": 9007199254740993}')
    with pytest.raises(ReceiptBundleError, match="safe integers"):
        parse_receipt_bundle_json('{"a": -9007199254740993}')
    assert parse_receipt_bundle_json('{"a": 9007199254740991}') == {"a": 9007199254740991}
    _, bundle = load("eql-search.json")
    bundle["receipt"]["durationMs"] = 2**53
    with pytest.raises(ReceiptBundleError, match="safe integers"):
        verify_receipt_bundle_v1(bundle, IMAGE)


def test_internal_errors_surface_as_receipt_bundle_error():
    # Helpers mirror TypeScript code that throws plain errors; the public API
    # re-raises them as ReceiptBundleError with the message unchanged.
    _, bundle = load("eql-search.json")
    bundle["receipt"]["durationMs"] = 1.5
    with pytest.raises(ReceiptBundleError) as caught:
        verify_receipt_bundle_v1(bundle, IMAGE)
    assert type(caught.value) is ReceiptBundleError
    assert str(caught.value) == "V5 CBOR numbers must be safe integers."


def run_cli(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-m", "knolo.receipt_bundle_cli", *args],
        capture_output=True,
        text=True,
        cwd=FIXTURES,
        env={"PYTHONPATH": str(Path(__file__).resolve().parents[1] / "src")},
    )


def test_cli_verify_and_cite_match_the_library():
    verify = run_cli("verify", "eql-search.json", "--pack", "image.v5")
    assert verify.returncode == 0, verify.stderr
    assert json.loads(verify.stdout) == EXPECTED["cases"]["eql-search.json"]["image"]["report"]
    cite = run_cli("cite", "eql-search.json", "--pack", "image.v5")
    assert cite.returncode == 0, cite.stderr
    assert json.loads(cite.stdout) == EXPECTED["cases"]["eql-search.json"]["cite"]


def test_cli_failure_exits_non_zero_and_prints_nothing_on_stdout():
    for command in ("verify", "cite"):
        result = run_cli(command, "neg-tampered-record.json", "--pack", "image.v5")
        assert result.returncode == 1
        assert result.stdout == ""
        assert "Receipt bundle record digest mismatch." in result.stderr
    missing = run_cli("verify", "does-not-exist.json", "--pack", "image.v5")
    assert missing.returncode == 1
    assert missing.stdout == ""
