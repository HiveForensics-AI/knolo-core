#!/usr/bin/env python3
"""Field-selection checks for the optional DataFlash extractor. pymavlink is not required."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

import extract_dataflash
import extract_ulog


ROOT = Path(__file__).resolve().parents[2]


def msg(kind, **fields):
    return {"type": kind, **fields}


def pairs(events):
    return [(event["kind"], event["timestampUs"], event["fields"]) for event in events]


class DataFlashTests(unittest.TestCase):
    def test_high_rate_messages_are_discarded_before_selection(self):
        def source():
            yield msg("IMU", TimeUS=1, AccX=1)
            yield msg("ARM", TimeUS=1000, ArmState=1)
            yield msg("ATT", TimeUS=2, Roll=1)
            yield msg("MSG", TimeUS=3, Message="Failsafe")

        kept = list(extract_dataflash.iter_relevant(source()))
        self.assertEqual([item["type"] for item in kept], ["ARM", "MSG"])
        events = extract_dataflash.collect(extract_dataflash.iter_relevant(source()))
        self.assertEqual(pairs(events), [("arming", 1000, {"state": "armed"})])

    def test_compass_flight_mode_crash_gps_and_msg_emit_nothing(self):
        events = extract_dataflash.collect([
            msg("MSG", TimeUS=1000, Message="Failsafe battery"),
            msg("ERR", TimeUS=2000, Subsys=3, ECode=1),
            msg("ERR", TimeUS=3000, Subsys=7, ECode=1),
            msg("ERR", TimeUS=4000, Subsys=10, ECode=1),
            msg("ERR", TimeUS=5000, Subsys=12, ECode=1),
            msg("FMT", TimeUS=6000, Name="ERR"),
        ])
        self.assertEqual(events, [])

    def test_fence_is_failsafe_and_radio_is_link_only(self):
        events = extract_dataflash.collect([
            msg("ERR", TimeUS=1000, Subsys=9, ECode=0),
            msg("ERR", TimeUS=2000, Subsys=9, ECode=1),
            msg("ERR", TimeUS=3000, Subsys=9, ECode=2),
            msg("ERR", TimeUS=4000, Subsys=9, ECode=0),
            msg("ERR", TimeUS=5000, Subsys=5, ECode=0),
            msg("ERR", TimeUS=6000, Subsys=5, ECode=1),
            msg("ERR", TimeUS=7000, Subsys=5, ECode=0),
            msg("ERR", TimeUS=8000, Subsys=8, ECode=1),
        ])
        self.assertEqual(pairs(events), [
            ("failsafe-assert", 2000, {"name": "failsafe-fence"}),
            ("failsafe-assert", 3000, {"name": "failsafe-fence"}),
            ("failsafe-clear", 4000, {"name": "failsafe-fence"}),
            ("link-loss", 6000, {}),
            ("link-restored", 7000, {}),
            ("link-loss", 8000, {}),
        ])
        self.assertEqual(events[0]["text"], "FAILSAFE failsafe-fence asserted at 2000 us.")
        self.assertEqual(events[3]["text"], "link loss recorded at 6000 us.")
        self.assertEqual(events[0]["byteStart"], 0)
        self.assertEqual(events[0]["byteEnd"], 0)
        self.assertNotIn("failsafe-assert", [event["kind"] for event in events[3:]])

    def test_failsafe_after_one_that_was_not_cleared(self):
        # Two flights in one log. The vehicle landed outside the fence, so the first
        # breach was never cleared. A battery failsafe never is: low, then critical.
        events = extract_dataflash.collect([
            msg("ARM", TimeUS=1000, ArmState=1),
            msg("ERR", TimeUS=2000, Subsys=9, ECode=8),
            msg("ARM", TimeUS=3000, ArmState=0),
            msg("ARM", TimeUS=4000, ArmState=1),
            msg("ERR", TimeUS=5000, Subsys=9, ECode=8),
            msg("ERR", TimeUS=6000, Subsys=9, ECode=0),
            msg("ERR", TimeUS=7000, Subsys=9, ECode=0),
            msg("ERR", TimeUS=8000, Subsys=6, ECode=1),
            msg("ERR", TimeUS=9000, Subsys=6, ECode=1),
        ])
        self.assertEqual(
            [(e["kind"], e["timestampUs"], e["fields"]["name"]) for e in events if e["kind"] != "arming"],
            [
                ("failsafe-assert", 2000, "failsafe-fence"),
                ("failsafe-assert", 5000, "failsafe-fence"),
                ("failsafe-clear", 6000, "failsafe-fence"),
                ("failsafe-assert", 8000, "failsafe-batt"),
                ("failsafe-assert", 9000, "failsafe-batt"),
            ],
        )

    def test_each_failsafe_subsys_uses_its_name(self):
        messages = []
        expected = []
        for index, (subsys, name) in enumerate(sorted(extract_dataflash.FAILSAFE_NAMES.items())):
            timestamp = (index + 1) * 10
            messages.append(msg("ERR", TimeUS=timestamp, Subsys=subsys, ECode=1))
            expected.append((timestamp, name))
        events = extract_dataflash.collect(messages)
        self.assertEqual(
            [(event["timestampUs"], event["fields"]["name"]) for event in events],
            expected,
        )
        self.assertTrue(all(event["kind"] == "failsafe-assert" for event in events))

    def test_battery_instance_zero_crosses_below_20(self):
        events = extract_dataflash.collect([
            msg("BAT", TimeUS=1000, Inst=1, RemPct=5),
            msg("BAT", TimeUS=2000, Inst=0, RemPct=25),
            msg("BAT", TimeUS=3000, Inst=0, RemPct=20),
            msg("BAT", TimeUS=4000, Inst=0, RemPct=19),
            msg("BAT", TimeUS=5000, Inst=0, RemPct=5),
            msg("BAT", TimeUS=6000, Inst=0, RemPct=40),
            msg("BAT", TimeUS=7000, Inst=0, RemPct=10),
        ])
        self.assertEqual(pairs(events), [
            ("battery-threshold", 4000, {"level": "low"}),
            ("battery-threshold", 7000, {"level": "low"}),
        ])
        self.assertEqual(events[0]["text"], "battery threshold crossed at 4000 us. level low.")

    def test_arm_and_mode_emit_on_change(self):
        events = extract_dataflash.collect([
            msg("ARM", TimeUS=1000, ArmState=0),
            msg("ARM", TimeUS=2000, ArmState=0),
            msg("ARM", TimeUS=3000, ArmState=1),
            msg("ARM", TimeUS=4000, ArmState=2),
            msg("MODE", TimeUS=5000, Mode=4, ModeNum=99),
            msg("MODE", TimeUS=6000, Mode=4, ModeNum=1),
            msg("MODE", TimeUS=7000, ModeNum=7),
            msg("ARM", TimeUS=8000, ArmState=0),
        ])
        self.assertEqual(pairs(events), [
            ("arming", 1000, {"state": "disarmed"}),
            ("arming", 3000, {"state": "armed"}),
            ("nav-mode", 5000, {"mode": "mode-4"}),
            ("nav-mode", 7000, {"mode": "mode-7"}),
            ("arming", 8000, {"state": "disarmed"}),
        ])
        self.assertEqual(events[2]["text"], "NAV_STATE mode-4 at 5000 us.")

    def test_mode_has_the_name_of_the_vehicle_in_the_log(self):
        modes = {"Copter": {2: "ALT_HOLD", 11: "DRIFT"}, "Plane": {11: "RTL"}}

        def names(*firmware):
            events = extract_dataflash.collect([
                *(msg("MSG", TimeUS=1000, Message=text) for text in firmware),
                msg("MODE", TimeUS=2000, Mode=2),
                msg("MODE", TimeUS=3000, Mode=11),
                msg("MSG", TimeUS=4000, Message="Plane V1 ahead"),
                msg("MODE", TimeUS=5000, Mode=11),
                msg("MODE", TimeUS=6000, Mode=99),
            ], modes)
            return [event["fields"]["mode"] for event in events]

        self.assertEqual(names("ArduCopter V4.6.3 (3fc7011a)"), ["alt-hold", "drift", "mode-99"])
        self.assertEqual(names("APM:Copter V3.6.9 (6e4d8b8a)"), ["alt-hold", "drift", "mode-99"])
        self.assertEqual(names("ArduPlane V4.6.3 (3fc7011a)"), ["mode-2", "rtl", "mode-99"])
        self.assertEqual(names("Throttle armed", "Follow the Copter V4"), ["mode-2", "mode-11", "mode-99"])

    def test_planes_and_rovers_report_link_and_battery_failsafes_in_status_lines(self):
        def edges(firmware, *lines):
            messages = [msg("MSG", TimeUS=0, Message=firmware)]
            messages += [msg("MSG", TimeUS=time, Message=line) for time, line in enumerate(lines, 1)]
            return [
                (event["timestampUs"], event["kind"], *event["fields"].values())
                for event in extract_dataflash.collect(messages)
            ]

        flight = [
            "Throttle failsafe off",
            "Throttle failsafe on",
            "RC Short Failsafe: switched to Circle",
            "GCS Failsafe On: switched to RTL",
            "Throttle failsafe off",
            "RC Long Failsafe Cleared",
            "GCS Failsafe Off",
            "Battery 1 is low 10.91V used 579 mAh",
            "Battery 1 is critical 9.71V used 676 mAh",
            "Battery 1 is powering off",
            "Test: Throttle failsafe on",
        ]
        self.assertEqual(edges("ArduPlane V4.7.3 (d9c5097c)", *flight), [
            (2, "link-loss"),
            (4, "link-loss"),
            (5, "link-restored"),
            (7, "link-restored"),
            (8, "failsafe-assert", "failsafe-batt"),
            (9, "failsafe-assert", "failsafe-batt"),
        ])
        drive = ["GCS Failsafe Cleared", "Radio Failsafe", "GCS Failsafe Cleared", "Radio Failsafe Cleared"]
        self.assertEqual(edges("ArduRover V4.7.3 (d9c5097c)", *drive), [(2, "link-loss"), (3, "link-restored")])
        # A copter writes these to ERR as well.
        self.assertEqual(edges("ArduCopter V4.7.3 (d9c5097c)", *flight, *drive), [])
        self.assertEqual(edges("Frame: QUAD", *flight, *drive), [])

    def test_schema_accepts_a_dataflash_document(self):
        import jsonschema

        events = extract_dataflash.collect([
            msg("ARM", TimeUS=1000, ArmState=1),
            msg("ERR", TimeUS=2000, Subsys=9, ECode=1),
        ])
        extract_ulog.assign_unique_ids(events)
        events.sort(key=lambda item: (item["timestampUs"], item["kind"], item["byteStart"], item["id"]))
        document = {
            "format": "flight-events-1",
            "parser": {"id": "pymavlink", "version": "2.4.50"},
            "log": {"sha256": "sha256-" + ("ab" * 32), "byteLength": 12, "format": "dataflash"},
            "events": events,
        }
        schema = json.loads((ROOT / "schemas/experimental/flight/flight-events-v1.schema.json").read_text())
        jsonschema.validate(document, schema)


if __name__ == "__main__":
    unittest.main()
