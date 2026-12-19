from __future__ import annotations

import hashlib
import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
sys.path.insert(0, str(REPO_ROOT / "packages" / "core-python" / "src"))
sys.path.insert(0, str(HERE))

from build_pack import build_v5_image_bytes
from knolo import (
    InvalidKnowledgeImageError,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)


class HttpResiliencePackTests(unittest.TestCase):
    def setUp(self) -> None:
        self.pin = json.loads((HERE / "pin.json").read_text(encoding="utf-8"))
        self.pack_bytes = (HERE / "http-resilience.v5").read_bytes()

    def test_committed_pack_matches_pin_and_verifies(self) -> None:
        actual_sha = "sha256-" + hashlib.sha256(self.pack_bytes).hexdigest()
        self.assertEqual(actual_sha, self.pin["sha256"])
        self.assertEqual(len(self.pack_bytes), self.pin["bytes"])

        verification = verify_knowledge_image_v5(self.pack_bytes)
        self.assertTrue(verification.valid)
        self.assertEqual(verification.state_root, self.pin["stateRoot"])
        self.assertEqual(verification.commit_digest, self.pin["commitDigest"])
        self.assertEqual(verification.active_superblock, "A")

    def test_rebuild_from_corpus_is_byte_identical(self) -> None:
        rebuilt = build_v5_image_bytes(HERE / "corpus")
        self.assertEqual(rebuilt, self.pack_bytes)

    def test_mcp_config_pin_matches_pin_json(self) -> None:
        mcp_cfg = json.loads((HERE / "knolo-mcp.json").read_text(encoding="utf-8"))
        mount = mcp_cfg["mounts"][0]
        self.assertEqual(mount["sha256"], self.pin["sha256"])
        self.assertEqual(mount["stateRoot"], self.pin["stateRoot"])

    def test_deterministic_v5_eql_queries(self) -> None:
        image = mount_knowledge_image_v5(self.pack_bytes)
        by_id = {obj.id: obj for obj in image.objects}

        res1 = query_knowledge_image_v5(
            image,
            'FROM runbook WHERE meta.topic = "idempotency" SEARCH "idempotency-key" LIMIT 5',
        )
        self.assertEqual(len(res1.hits), 1)
        self.assertEqual(by_id[res1.hits[0].object_id].meta["source"], "corpus/idempotency-keys.md")

        res2 = query_knowledge_image_v5(
            image,
            'FROM * WHERE meta.severity = "critical" ORDER BY meta.priority ASC LIMIT 5',
        )
        sources = [by_id[h.object_id].meta["source"] for h in res2.hits]
        self.assertEqual(sorted(sources), ["corpus/idempotency-keys.md", "corpus/outbox-deduplication.md"])

        res3 = query_knowledge_image_v5(
            image,
            'FROM runbook WHERE meta.rfc = "rfc9110" ORDER BY meta.priority ASC LIMIT 5',
        )
        self.assertEqual(
            [by_id[h.object_id].meta["source"] for h in res3.hits],
            ["corpus/retry-backoff-jitter.md", "corpus/retry-after-headers.md"],
        )

    def test_tampered_pack_fails_closed(self) -> None:
        corrupted = bytearray(self.pack_bytes)
        corrupted[-1] ^= 0x01
        with self.assertRaises(InvalidKnowledgeImageError):
            verify_knowledge_image_v5(bytes(corrupted))


if __name__ == "__main__":
    unittest.main()
