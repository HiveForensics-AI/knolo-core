"""Offline validation tests for the Llama Stack registration config."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from register import registration_args


class RegistrationArgsTests(unittest.TestCase):
    def test_builds_expected_toolgroup(self) -> None:
        self.assertEqual(
            registration_args("http://127.0.0.1:8002/sse"),
            {
                "toolgroup_id": "mcp::knolo",
                "provider_id": "model-context-protocol",
                "mcp_endpoint": {"uri": "http://127.0.0.1:8002/sse"},
            },
        )

    def test_accepts_tls_endpoint(self) -> None:
        self.assertEqual(
            registration_args("https://mcp.example.test/sse")["mcp_endpoint"],
            {"uri": "https://mcp.example.test/sse"},
        )

    def test_rejects_non_http_endpoint(self) -> None:
        for endpoint in ("stdio://knolo", "ftp://example.test/sse", "", "/sse"):
            with self.subTest(endpoint=endpoint):
                with self.assertRaises(ValueError):
                    registration_args(endpoint)


if __name__ == "__main__":
    unittest.main()
