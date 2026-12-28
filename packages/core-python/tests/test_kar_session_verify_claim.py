"""Regression tests for KAR evaluation envelope verification in Python."""

from __future__ import annotations

import json
from pathlib import Path
import unittest

from knolo import evaluate_kar_v5, verify_kar_v5

ROOT = Path(__file__).resolve().parents[3]
KAR_CASES = ROOT / "packages/core-rust/tests/fixtures/kar-v1/cases.json"


def _support_case() -> tuple[bytes, str, str, str, dict]:
    manifest = json.loads(KAR_CASES.read_text(encoding="utf-8"))
    case = next(item for item in manifest["cases"] if item["id"] == "support")
    image = bytes.fromhex(case["imageHex"])
    sidecar = json.dumps(case["sidecar"], separators=(",", ":"))
    plan = json.dumps(case["plan"], separators=(",", ":"))
    proposition = case["proposition"]
    evaluation = evaluate_kar_v5(image, sidecar, proposition, plan)
    return image, sidecar, proposition, plan, json.loads(evaluation.json)


class KarSessionVerifyClaimTests(unittest.TestCase):
    def test_rejects_non_string_proposition_in_evaluation_envelope(self) -> None:
        image, sidecar, proposition, plan, envelope = _support_case()
        for bad_prop in (None, 123, True, [], {"text": proposition}):
            with self.subTest(bad_prop=bad_prop):
                tampered = dict(envelope)
                tampered["proposition"] = bad_prop
                verdict = verify_kar_v5(
                    image, sidecar, proposition, plan, json.dumps(tampered)
                )
                self.assertFalse(verdict.ok)
                self.assertEqual(verdict.code, "KAR_RESULT_MISMATCH")
                self.assertEqual(verdict.reason, "proposition mismatch")

    def test_rejects_double_wrapped_certificate_envelope(self) -> None:
        image, sidecar, proposition, plan, envelope = _support_case()
        nested = {"certificate": {"certificate": envelope["certificate"]}}
        verdict = verify_kar_v5(
            image, sidecar, proposition, plan, json.dumps(nested)
        )
        self.assertFalse(verdict.ok)
        self.assertEqual(verdict.code, "KAR_RESULT_INVALID")

    def test_rejects_tampered_api_and_version_in_evaluation_envelope(self) -> None:
        image, sidecar, proposition, plan, envelope = _support_case()

        bad_api = dict(envelope)
        bad_api["api"] = "forged-api"
        api_verdict = verify_kar_v5(
            image, sidecar, proposition, plan, json.dumps(bad_api)
        )
        self.assertFalse(api_verdict.ok)
        self.assertEqual(api_verdict.code, "KAR_RESULT_MISMATCH")
        self.assertEqual(api_verdict.reason, "api mismatch")

        bad_version = dict(envelope)
        bad_version["version"] = "99.0"
        version_verdict = verify_kar_v5(
            image, sidecar, proposition, plan, json.dumps(bad_version)
        )
        self.assertFalse(version_verdict.ok)
        self.assertEqual(version_verdict.code, "KAR_RESULT_MISMATCH")
        self.assertEqual(version_verdict.reason, "version mismatch")

    def test_honest_evaluation_and_bare_certificate_still_verify(self) -> None:
        image, sidecar, proposition, plan, envelope = _support_case()
        self.assertTrue(
            verify_kar_v5(image, sidecar, proposition, plan, json.dumps(envelope)).ok
        )
        self.assertTrue(
            verify_kar_v5(
                image, sidecar, proposition, plan, json.dumps(envelope["certificate"])
            ).ok
        )


if __name__ == "__main__":
    unittest.main()
