"""Unit tests for the DSPy Knolo V5 retriever and pin verification."""

from __future__ import annotations

import base64
import hashlib
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
for candidate in (str(HERE), str(ROOT / "packages" / "core-python" / "src")):
    if candidate not in sys.path:
        sys.path.insert(0, candidate)

from knolo import InvalidKnowledgeImageError  # noqa: E402
from retriever import KnoloV5Retriever, normalize_sha256_pin  # noqa: E402

FIXTURE_PATH = ROOT / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"
EXPECTED_COMMIT_DIGEST = "sha256-7a6ed0a7e488ee085053d6d8d885141e0a8b6abd5c40bd552e4d2b10b721b177"


class KnoloDSPyRetrieverTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.raw = base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip(), validate=True)
        cls.physical_sha = "sha256-" + hashlib.sha256(cls.raw).hexdigest()

    def test_normalize_sha256_pin_accepts_canonical_and_bare_hex(self) -> None:
        digest = "a" * 64
        self.assertEqual(normalize_sha256_pin(digest), f"sha256-{digest}")
        self.assertEqual(normalize_sha256_pin(f"sha256-{digest}"), f"sha256-{digest}")

    def test_normalize_sha256_pin_rejects_malformed_values(self) -> None:
        for bad in ("", "sha256-short", "A" * 64, "sha256-" + "g" * 64):
            with self.assertRaises(ValueError):
                normalize_sha256_pin(bad)
        with self.assertRaises(TypeError):
            normalize_sha256_pin(None)  # type: ignore[arg-type]

    def test_rejects_mismatched_physical_sha256_or_state_root(self) -> None:
        with self.assertRaises(InvalidKnowledgeImageError):
            KnoloV5Retriever(
                self.raw,
                expected_sha256="sha256-" + "f" * 64,
                expected_state_root=EXPECTED_STATE_ROOT,
            )
        with self.assertRaises(InvalidKnowledgeImageError):
            KnoloV5Retriever(
                self.raw,
                expected_sha256=self.physical_sha,
                expected_state_root="sha256-" + "e" * 64,
            )

    def test_lexical_and_eql_retrieval_produce_pinned_citations(self) -> None:
        rm = KnoloV5Retriever.from_base64_fixture(
            FIXTURE_PATH,
            expected_sha256=self.physical_sha,
            expected_state_root=EXPECTED_STATE_ROOT,
            k=3,
        )
        self.assertEqual(rm.state_root, EXPECTED_STATE_ROOT)
        self.assertEqual(rm.commit_digest, EXPECTED_COMMIT_DIGEST)

        lex = rm("hello")
        self.assertEqual(len(lex.passages), 1)
        self.assertIn("hello", lex.passages[0].lower())
        self.assertEqual(lex.citations[0]["stateRoot"], EXPECTED_STATE_ROOT)
        self.assertEqual(lex.citations[0]["physicalDigest"], self.physical_sha)

        # Multi-query deduplicates identical object IDs across queries.
        deduped = rm(["hello", "hello world"], k=3)
        self.assertEqual(len(deduped.passages), 1)

        eql = rm('FROM metadata SEARCH "hello" LIMIT 5')
        self.assertEqual(len(eql.passages), 1)
        self.assertTrue(eql.citations[0]["planRoot"].startswith("sha256-"))
        self.assertTrue(eql.citations[0]["resultRoot"].startswith("sha256-"))

    def test_rejects_invalid_k_and_query_types(self) -> None:
        with self.assertRaises(ValueError):
            KnoloV5Retriever(
                self.raw,
                expected_sha256=self.physical_sha,
                expected_state_root=EXPECTED_STATE_ROOT,
                k=0,
            )
        rm = KnoloV5Retriever(
            self.raw,
            expected_sha256=self.physical_sha,
            expected_state_root=EXPECTED_STATE_ROOT,
        )
        with self.assertRaises(ValueError):
            rm("hello", k=False)  # type: ignore[arg-type]
        with self.assertRaises(TypeError):
            rm([123])  # type: ignore[list-item]


if __name__ == "__main__":
    unittest.main()
