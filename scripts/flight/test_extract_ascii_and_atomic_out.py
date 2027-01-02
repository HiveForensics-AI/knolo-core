"""Regression tests for ASCII-only flight tokens, symlink-safe atomic --out, and fd safety."""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import sys
import tempfile
import unittest
import warnings

FLIGHT_DIR = Path(__file__).resolve().parent
ROOT = FLIGHT_DIR.parent.parent
if str(FLIGHT_DIR) not in sys.path:
    sys.path.insert(0, str(FLIGHT_DIR))

import extract_dataflash
import extract_rosbag2
import extract_ulog

CLI_TOKEN_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")


def _try_symlink(target: Path, link_path: Path) -> bool:
    try:
        os.symlink(target, link_path)
        return True
    except OSError:
        return False


class FlightExtractorHardeningTests(unittest.TestCase):
    def test_ascii_only_tokens_and_event_ids_match_cli_schema(self) -> None:
        self.assertFalse(extract_ulog.token_ok("AUTO_\u00e9"))
        self.assertFalse(extract_ulog.token_ok("AUTO_\u0660"))
        self.assertFalse(extract_ulog.token_ok("\uff21BC"))
        self.assertTrue(extract_ulog.token_ok("AUTO.LOITER_1"))

        sanitized = extract_ulog.token_of("AUTO_\u00e9_\u0660")
        self.assertTrue(sanitized.isascii())
        self.assertRegex(sanitized, CLI_TOKEN_RE)

        eid = extract_ulog.event_id("nav-mode", 1000, {"mode": "AUTO_\u00e9_\u0660"})
        self.assertTrue(eid.isascii())
        self.assertRegex(eid, CLI_TOKEN_RE)

        # Pure non-ASCII mode string yields None in extract_rosbag2.mode_token.
        self.assertIsNone(extract_rosbag2.mode_token("\u00e9\u0660\uff21"))

        events = extract_rosbag2.collect(
            [
                {
                    "msgtype": "mavros_msgs/msg/State",
                    "timestamp_ns": 1_000_000,
                    "fields": {"mode": "AUTO_\u00e9_\u0660"},
                }
            ]
        )
        self.assertEqual(len(events), 1)
        self.assertRegex(events[0]["id"], CLI_TOKEN_RE)
        self.assertRegex(events[0]["fields"]["mode"], CLI_TOKEN_RE)
        self.assertTrue(events[0]["id"].isascii())

        import jsonschema

        schema = json.loads(
            (ROOT / "schemas/experimental/flight/flight-events-v1.schema.json").read_text(
                encoding="utf-8"
            )
        )
        document = {
            "format": "flight-events-1",
            "parser": {"id": "rosbags", "version": extract_rosbag2.PINNED_VERSION},
            "log": {
                "sha256": "sha256-" + ("ab" * 32),
                "byteLength": 4,
                "format": "rosbag2",
            },
            "events": events,
        }
        jsonschema.validate(document, schema)

    def test_write_json_atomic_and_write_document_refuse_symlinks_and_leave_no_temp_files(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory(prefix="knolo-flight-out-") as tmp:
            base = Path(tmp)
            log_file = base / "sample.bin"
            log_file.write_bytes(b"flight-log-bytes")

            # Clean atomic writes across rosbag2 and dataflash (no ResourceWarning fd leak).
            out_ros = base / "ros.json"
            out_df = base / "df.json"
            with warnings.catch_warnings():
                warnings.simplefilter("error", ResourceWarning)
                self.assertEqual(
                    extract_rosbag2.write_document(log_file, str(out_ros), []), 0
                )
                self.assertEqual(
                    extract_dataflash.write_document(str(log_file), str(out_df), []), 0
                )

            self.assertEqual(
                json.loads(out_ros.read_text(encoding="utf-8"))["log"]["format"],
                "rosbag2",
            )
            self.assertEqual(
                json.loads(out_df.read_text(encoding="utf-8"))["log"]["format"],
                "dataflash",
            )
            tmp_leftovers = [p.name for p in base.iterdir() if p.name.endswith(".tmp")]
            self.assertEqual(tmp_leftovers, [])

            # Symlink refusal (both live symlink to victim file and dangling symlink).
            victim = base / "victim.txt"
            victim.write_text("do-not-overwrite", encoding="utf-8")
            live_link = base / "out-link.json"
            dangling_link = base / "dangling-link.json"
            if not _try_symlink(victim, live_link):
                self.skipTest("File symlink creation is not permitted")
            os.symlink(base / "missing-target.json", dangling_link)

            with self.assertRaisesRegex(ValueError, "FLIGHT_OUT_SYMLINK"):
                extract_ulog.write_json_atomic(live_link, {"format": "flight-events-1"})
            with self.assertRaisesRegex(ValueError, "FLIGHT_OUT_SYMLINK"):
                extract_ulog.write_json_atomic(
                    dangling_link, {"format": "flight-events-1"}
                )
            self.assertEqual(
                extract_rosbag2.write_document(log_file, str(live_link), []), 1
            )
            self.assertEqual(
                extract_dataflash.write_document(str(log_file), str(live_link), []), 1
            )
            self.assertEqual(
                extract_dataflash.write_document(
                    str(log_file), str(dangling_link), []
                ),
                1,
            )
            self.assertEqual(victim.read_text(encoding="utf-8"), "do-not-overwrite")
            self.assertEqual(
                [p.name for p in base.iterdir() if p.name.endswith(".tmp")], []
            )


if __name__ == "__main__":
    unittest.main()
