#!/usr/bin/env python3
"""Field-selection checks for the optional ULog extractor. pyulog is not required."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import sys
import tempfile
import types
import unittest
from importlib.metadata import PackageNotFoundError
from pathlib import Path
from unittest import mock

import extract_ulog


ROOT = Path(__file__).resolve().parents[2]


class Dataset:
    def __init__(self, name: str, changes: dict, data: dict | None = None):
        self.name = name
        self._changes = changes
        self.data = data if data is not None else {field: [] for field in changes}

    def list_value_changes(self, field: str):
        if field not in self._changes:
            raise KeyError(field)
        return self._changes[field]


class Log:
    def __init__(self, datasets: list):
        self.data_list = datasets


def kinds(events: list[dict]) -> list[str]:
    return [event["kind"] for event in events]


class ExtractTests(unittest.TestCase):
    def test_failsafe_boolean_ignores_defer_state(self):
        status = Dataset(
            "vehicle_status",
            {
                "failsafe": [(10, 0), (20, 1), (30, 0)],
                "failsafe_defer_state": [(10, 0), (15, 1), (25, 2)],
                "failsafe_and_user_took_over": [(10, 0), (30, 1)],
            },
        )
        events = extract_ulog.collect(Log([status]))
        self.assertEqual(kinds(events), ["failsafe-assert", "failsafe-clear"])
        self.assertEqual(events[0]["fields"], {"name": "failsafe"})
        self.assertNotIn("failsafe_defer_state", json.dumps(events))

    def test_link_loss_uses_gcs_connection_lost_not_telemetry(self):
        status = Dataset(
            "vehicle_status",
            {"gcs_connection_lost": [(10, 0), (30, 1), (40, 0)]},
        )
        telemetry = Dataset(
            "telemetry_status",
            {
                "heartbeat_type": [(10, 1), (30, 0)],
                "type": [(10, 1), (30, 0)],
                "heartbeat_type_gcs": [(10, 1), (30, 0)],
            },
        )
        events = extract_ulog.collect(Log([status, telemetry]))
        self.assertEqual(kinds(events), ["link-loss", "link-restored"])
        self.assertEqual(events[0]["fields"], {})
        self.assertEqual(events[0]["timestampUs"], 30)
        self.assertEqual(events[1]["timestampUs"], 40)

    def test_older_data_link_lost_is_used_when_gcs_field_is_absent(self):
        status = Dataset(
            "vehicle_status",
            {
                "data_link_lost": [(5, 1), (9, 0)],
                "rc_signal_lost": [(7, 1)],
            },
        )
        events = extract_ulog.collect(Log([status]))
        self.assertEqual(
            [(event["kind"], event["timestampUs"]) for event in events],
            [("link-loss", 5), ("link-restored", 9), ("link-loss", 7)],
        )

    def test_gcs_field_wins_over_the_old_data_link_name(self):
        names = {"gcs_connection_lost", "data_link_lost", "high_latency_data_link_lost"}
        self.assertEqual(
            extract_ulog.link_loss_fields(names),
            ["gcs_connection_lost", "high_latency_data_link_lost"],
        )

    def test_duplicate_suffix_survives_a_64_character_base(self):
        base = "a" * 64
        events = [{"id": base}, {"id": base}]
        extract_ulog.assign_unique_ids(events)
        self.assertEqual(events[0]["id"], base)
        self.assertEqual(len(events[1]["id"]), 64)
        self.assertTrue(events[1]["id"].endswith("-1"))
        self.assertNotEqual(events[0]["id"], events[1]["id"])
        self.assertTrue(extract_ulog.token_ok(events[1]["id"]))

    def test_schema_matches_ingest_constraints(self):
        import jsonschema

        schema = json.loads((ROOT / "schemas/experimental/flight/flight-events-v1.schema.json").read_text())
        fixture = json.loads((ROOT / "examples/flight-ops/events.json").read_text())
        jsonschema.validate(fixture, schema)
        rejected = json.loads(json.dumps(fixture))
        rejected["parser"]["id"] = "my parser"
        rejected["events"] = []
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate(rejected, schema)
        loose = json.loads(json.dumps(fixture))
        loose["events"][0]["fields"]["extra"] = "nope"
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate(loose, schema)


class ParserVersionTests(unittest.TestCase):
    """pyulog 1.2.4 has no __version__, so the pin has to read the package metadata."""

    def run_main(self, installed):
        # A module as pyulog 1.2.4 ships it: no version attribute.
        pyulog = types.ModuleType("pyulog")
        pyulog.ULog = lambda path: Log([Dataset("vehicle_status", {"failsafe": [(10, 0), (20, 1)]})])

        def version(name):
            self.assertEqual(name, "pyulog")
            if installed is None:
                raise PackageNotFoundError(name)
            return installed

        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / "flight.ulg"
            out = Path(tmp) / "events.json"
            log.write_bytes(b"ulog bytes")
            stderr = io.StringIO()
            with (
                mock.patch.dict(sys.modules, {"pyulog": pyulog}),
                mock.patch("importlib.metadata.version", version),
                mock.patch.object(sys, "argv", ["extract_ulog.py", "--log", str(log), "--out", str(out)]),
                contextlib.redirect_stdout(io.StringIO()),
                contextlib.redirect_stderr(stderr),
            ):
                code = extract_ulog.main()
            document = json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
        return code, stderr.getvalue(), document

    def test_the_pinned_version_reads_a_log(self):
        code, stderr, document = self.run_main("1.2.4")
        self.assertEqual(code, 0, stderr)
        self.assertNotIn("FLIGHT_", stderr)
        self.assertEqual(kinds(document["events"]), ["failsafe-assert"])
        self.assertEqual(document["parser"], {"id": "pyulog", "version": "1.2.4"})
        self.assertEqual(
            document["log"]["sha256"], "sha256-" + hashlib.sha256(b"ulog bytes").hexdigest()
        )

    def test_another_version_is_refused_by_name(self):
        code, stderr, document = self.run_main("1.2.3")
        self.assertEqual(code, 1)
        self.assertEqual(stderr, "FLIGHT_PARSER_PIN: pyulog 1.2.3 is not 1.2.4\n")
        self.assertIsNone(document)

    def test_a_module_without_package_metadata_is_missing(self):
        code, stderr, document = self.run_main(None)
        self.assertEqual(code, 1)
        self.assertIn("FLIGHT_PARSER_MISSING", stderr)
        self.assertIsNone(document)


if __name__ == "__main__":
    unittest.main()
