"""Offline checks against real Burr, SQLite and the shared V5 support fixture."""

import json
import multiprocessing
import sqlite3
import subprocess
import tempfile
import unittest
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
from dataclasses import replace
from hashlib import sha256
from pathlib import Path

from evidence import Lookup, advance


class Handoff(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parents[2]
        fixture = tempfile.TemporaryDirectory(prefix="burr fixture ")
        cls.addClassCleanup(fixture.cleanup)
        subprocess.run(
            ["node", root / "examples/google_adk_python/prepare-fixture.mjs", fixture.name],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        cls.data = (Path(fixture.name) / "support.v5").read_bytes()

    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix="burr job ")
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "jobs.sqlite"
        image = Path(directory.name) / "source.v5"
        image.write_bytes(self.data)
        self.lookup = Lookup(
            image,
            "37fca55c331c6aeaf7b5036a07f1a3571b7c85d1a0bf5abc1cd09915b669b1e8",
            "sha256-b3b2aecdb4d6ac2fe9287d4a6a0ce2f36545cab0f588386f9bbdc284074c1cec",
            "enterprise refunds",
        )

    def test_worker_exits_before_quote(self):
        context = multiprocessing.get_context("spawn")
        with ProcessPoolExecutor(max_workers=1, mp_context=context) as pool:
            result = pool.submit(advance, self.db, "ticket", "locate", self.lookup).result()
        self.assertEqual(result, {"status": "queued"})
        quote = advance(self.db, "ticket", "quote", self.lookup)
        self.assertEqual(quote["status"], "matched")
        self.assertEqual(quote["text"], "Annual enterprise refunds are available within 30 days.")
        self.assertEqual(
            quote["objectId"],
            "sha256-5f7292b33ab6b0649b686cc61f9e206fac57ef55377192d985564c52c46a57fb",
        )
        with closing(sqlite3.connect(self.db)) as db:
            rows = db.execute("SELECT state FROM burr_state ORDER BY sequence_id").fetchall()
        self.assertEqual(len(rows), 2)
        for (state,) in rows:
            self.assertNotIn(self.lookup.phrase, state)
            self.assertNotIn(str(self.lookup.path), state)
            candidate = json.loads(state)["candidate"]
            self.assertEqual(
                candidate, {k: v for k, v in quote.items() if k not in {"text", "status"}}
            )

    def test_no_match_or_multiple_matches_cannot_be_quoted(self):
        for phrase in ("unicorn", "days"):
            request = replace(self.lookup, phrase=phrase)
            result = advance(self.db, phrase, "locate", request)
            self.assertEqual(result, {"status": "no_unique_match"})
            with self.assertRaisesRegex(ValueError, "no pending quote"):
                advance(self.db, phrase, "quote", self.lookup)

    def test_replay_requires_the_same_query_even_when_the_object_matches(self):
        advance(self.db, "ticket", "locate", self.lookup)
        changed = replace(self.lookup, phrase="annual")
        self.assertEqual(advance(self.db, "ticket", "quote", changed), {"status": "stale"})

    def test_wrong_root_or_digest_or_non_phrase(self):
        for key, value in (
            ("sha256", "0" * 64),
            ("state_root", "sha256-" + "0" * 64),
            ("phrase", 'refunds" LIMIT 1'),
        ):
            request = replace(self.lookup, **{key: value})
            result = advance(self.db, key, "locate", request)
            self.assertEqual(result, {"status": "invalid_source_or_phrase"})

    def test_replaced_image_is_rejected_even_if_digest_is_updated(self):
        advance(self.db, "ticket", "locate", self.lookup)
        truncated = self.data[:100]
        self.lookup.path.write_bytes(truncated)
        changed = replace(self.lookup, sha256=sha256(truncated).hexdigest())
        self.assertEqual(advance(self.db, "ticket", "quote", changed), {"status": "stale"})

    def test_missing_image_cannot_fall_back_to_previous_text(self):
        advance(self.db, "ticket", "locate", self.lookup)
        self.lookup.path.unlink()
        self.assertEqual(advance(self.db, "ticket", "quote", self.lookup), {"status": "stale"})

    def test_interleaved_jobs_and_duplicate_delivery(self):
        monthly = replace(self.lookup, phrase="monthly plans")
        advance(self.db, "A", "locate", self.lookup)
        advance(self.db, "B", "locate", monthly)
        self.assertIn("14 days", advance(self.db, "B", "quote", monthly)["text"])
        self.assertIn("30 days", advance(self.db, "A", "quote", self.lookup)["text"])
        with self.assertRaisesRegex(ValueError, "no pending quote"):
            advance(self.db, "A", "quote", self.lookup)


if __name__ == "__main__":
    unittest.main(verbosity=2)
