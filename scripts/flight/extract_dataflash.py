#!/usr/bin/env python3
"""Extract discrete ArduPilot DataFlash transitions into a flight-events-1 document.

Optional producer. npm test does not run this file and does not install pymavlink.
pymavlink is LGPLv3 and is not vendored. Sentence text comes from extract_ulog
so it matches packages/cli/bin/flight.mjs. Byte offsets are 0. The log hash is
the tamper bind.

ARM.ArmState emits on change, including the first sample. Non-zero is armed.
MODE emits the name of the mode, such as rtl or alt-hold. Each kind of vehicle has
its own numbers: 11 is rtl for a plane and drift for a copter. The firmware line
that ArduPilot writes at the start of a log says which one it is. Without that
line, or for a number that pymavlink has no name for, it emits mode-<number>.

ERR failsafe subsystems, and only these, are failsafe edges. Non-zero ECode is
asserted. Zero is cleared. An opening zero emits nothing. ArduPilot writes one
record for each failsafe, and it does not always write the zero, so a non-zero
record is a new failsafe even when the last one was not cleared. Subsys 5
(radio) and 8 (gcs) are link edges only, not a second failsafe. Compass,
flight-mode, crash-check, GPS, and every other ERR are ignored.

A plane or a rover writes no ERR for its radio, ground station, or battery. The
status line that ArduPilot sends at that moment, such as "Throttle failsafe on",
is the edge there. Only the lines in LINK_TEXT and BATTERY_TEXT count, and only
when the firmware line says Plane or Rover. All other MSG text is ignored.

BAT instance 0 emits battery-threshold level low when RemPct crosses below 20.
That threshold is producer policy, not an airworthiness limit. This script does
not decide that a flight was safe or compliant. It does not emit a scan sentence.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys

import extract_ulog

PINNED_VERSION = "2.4.50"
MAX_EVENTS = 10_000
PARSER_ID = "pymavlink"

# ArduPilot error_subsystem values that mean an asserted failsafe.
# Names are the enum names in lowercase. Radio (5) and GCS (8) are not here.
FAILSAFE_NAMES = {
    6: "failsafe-batt",
    9: "failsafe-fence",
    17: "failsafe-ekfinav",
    20: "failsafe-adsb",
    23: "failsafe-terrain",
    26: "failsafe-sensors",
    27: "failsafe-leak",
    29: "failsafe-vibe",
    31: "failsafe-deadreckon",
}

# Radio and GCS failsafe-enum values are link state, not failsafe events.
LINK_SUBSYS = {5, 8}

# "ArduCopter V4.6.3 (3fc7011a)", or "APM:Copter V3.6.9 (..." in older logs.
FIRMWARE = re.compile(r"(?:Ardu|APM:)?(Copter|Plane|Rover|Sub|Blimp) V\d")

# The vehicles that report these failsafes in a status line and not in ERR.
TEXT_VEHICLES = {"Plane", "Rover"}
LINK_TEXT = re.compile(r"(Throttle|Radio|GCS) failsafe(?: on\b.*| (off|cleared))?", re.IGNORECASE)
BATTERY_TEXT = re.compile(r"Battery \d+ is (?:low|critical) \d.*")

# High-rate messages are dropped while scanning. They are not retained.
RELEVANT_TYPES = frozenset({"ARM", "MODE", "ERR", "BAT", "MSG"})


def main() -> int:
    parser = argparse.ArgumentParser(description="Write flight-events-1 JSON from a DataFlash log.")
    parser.add_argument("--log", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    try:
        import pymavlink
        from pymavlink import DFReader, mavutil
    except ImportError:
        print("FLIGHT_PARSER_MISSING: install scripts/flight/requirements.txt", file=sys.stderr)
        return 1
    version = getattr(pymavlink, "__version__", "")
    if version != PINNED_VERSION:
        print(f"FLIGHT_PARSER_PIN: pymavlink {version or 'unknown'} is not {PINNED_VERSION}", file=sys.stderr)
        return 1
    try:
        reader = DFReader.DFReader_binary(args.log)
        events = collect(iter_dataflash(reader), vehicle_modes(mavutil))
    except Exception as error:  # DFReader raises its own parse errors
        print(f"FLIGHT_LOG_PARSE: {error}", file=sys.stderr)
        return 1
    return write_document(args.log, args.out, events)


def iter_dataflash(reader):
    """Yield ARM, MODE, ERR, BAT, and MSG. Other decoded types are discarded immediately."""
    while True:
        message = reader.recv_msg()
        if message is None:
            return
        if relevant_message(message):
            yield message


def relevant_message(message) -> bool:
    if isinstance(message, dict):
        return message.get("type") in RELEVANT_TYPES
    getter = getattr(message, "get_type", None)
    return bool(getter and getter() in RELEVANT_TYPES)


def iter_relevant(messages):
    for message in messages:
        if relevant_message(message):
            yield message


def vehicle_modes(mavutil) -> dict:
    """The mode names of pymavlink by number, for each vehicle in FIRMWARE."""
    types = {
        "Copter": mavutil.mavlink.MAV_TYPE_QUADROTOR,
        "Plane": mavutil.mavlink.MAV_TYPE_FIXED_WING,
        "Rover": mavutil.mavlink.MAV_TYPE_GROUND_ROVER,
        "Sub": mavutil.mavlink.MAV_TYPE_SUBMARINE,
        "Blimp": mavutil.mavlink.MAV_TYPE_AIRSHIP,
    }
    return {vehicle: mavutil.mode_mapping_bynumber(kind) for vehicle, kind in types.items()}


def collect(messages, modes=None) -> list[dict]:
    """Select events from DataFlash messages. pymavlink objects or plain dicts."""
    events = []
    vehicle = None
    previous_arm = None
    previous_mode = None
    err_active = {}
    battery_below = False
    for message in messages:
        kind, fields = as_record(message)
        text = str(fields.get("Message")) if kind == "MSG" else ""
        firmware = FIRMWARE.match(text)
        if firmware:
            vehicle = firmware[1]
        timestamp = time_us(fields)
        if timestamp is None:
            continue
        if kind == "ARM":
            state = arm_name(fields.get("ArmState"))
            if state is None or state == previous_arm:
                continue
            events.append(extract_ulog.make_event("arming", timestamp, {"state": state}))
            previous_arm = state
        elif kind == "MODE":
            number = mode_number(fields)
            if number is None or number == previous_mode:
                continue
            names = (modes or {}).get(vehicle, {})
            mode = names.get(number, f"mode-{number}").lower().replace("_", "-")
            events.append(extract_ulog.make_event("nav-mode", timestamp, {"mode": mode}))
            previous_mode = number
        elif kind in ("ERR", "MSG"):
            edge = err_edge(fields, err_active) if kind == "ERR" else text_edge(text, vehicle, err_active)
            if edge is None:
                continue
            rising, name = edge
            if name is None:
                kind_name = "link-loss" if rising else "link-restored"
                payload = {}
            else:
                kind_name = "failsafe-assert" if rising else "failsafe-clear"
                payload = {"name": name}
            events.append(extract_ulog.make_event(kind_name, timestamp, payload))
        elif kind == "BAT":
            level = remaining_pct(fields)
            if level is None:
                continue
            now = level < 20
            if now and not battery_below:
                events.append(extract_ulog.make_event("battery-threshold", timestamp, {"level": "low"}))
            battery_below = now
    return events


def as_record(message):
    if isinstance(message, dict):
        kind = message.get("type")
        fields = {key: value for key, value in message.items() if key != "type"}
        return kind, fields
    kind = message.get_type() if hasattr(message, "get_type") else None
    names = list(getattr(message, "_fieldnames", []) or [])
    fields = {}
    for name in names:
        try:
            fields[name] = getattr(message, name)
        except AttributeError:
            continue
    return kind, fields


def time_us(fields):
    if "TimeUS" not in fields:
        return None
    try:
        value = int(fields["TimeUS"])
    except (TypeError, ValueError):
        return None
    if value < 0:
        return 0
    return value


def arm_name(value):
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return "armed" if number != 0 else "disarmed"


def mode_number(fields):
    raw = fields.get("Mode")
    if raw is None:
        raw = fields.get("ModeNum")
    if raw is None:
        return None
    try:
        number = int(raw)
    except (TypeError, ValueError):
        return None
    if number < 0 or not extract_ulog.token_ok(f"mode-{number}"):
        return None
    return number


def err_edge(fields, err_active):
    """Return (rising, failsafe name or None for a link) or None for no edge."""
    try:
        subsys = int(fields["Subsys"])
        code = int(fields["ECode"])
    except (KeyError, TypeError, ValueError):
        return None
    if subsys in FAILSAFE_NAMES:
        name = FAILSAFE_NAMES[subsys]
    elif subsys in LINK_SUBSYS:
        name = None
    else:
        return None
    active = code != 0
    was_active = err_active.get(subsys, False)
    err_active[subsys] = active
    if not active and not was_active:
        return None
    return active, name


def text_edge(text, vehicle, active):
    """Like err_edge, for a status line of a plane or rover."""
    if vehicle not in TEXT_VEHICLES:
        return None
    if BATTERY_TEXT.fullmatch(text):
        return True, FAILSAFE_NAMES[6]
    link = LINK_TEXT.fullmatch(text)
    if link is None:
        return None
    # A rover has one state for both links, and the line that clears it can name the other one.
    source = "Rover" if vehicle == "Rover" else link[1].lower()
    rising = link[2] is None
    was_active = active.get(source, False)
    active[source] = rising
    if not rising and not was_active:
        return None
    return rising, None


def remaining_pct(fields):
    raw = fields.get("Inst", 0)
    try:
        if int(raw) != 0 or "RemPct" not in fields:
            return None
        return float(fields["RemPct"])
    except (TypeError, ValueError):
        return None


def write_document(log_path: str, out_path: str, events: list[dict]) -> int:
    extract_ulog.assign_unique_ids(events)
    events.sort(key=lambda item: (item["timestampUs"], item["kind"], item["byteStart"], item["id"]))
    if len(events) > MAX_EVENTS:
        print(f"FLIGHT_TOO_MANY_EVENTS: event count {len(events)} exceeds {MAX_EVENTS}", file=sys.stderr)
        return 1
    raw = open(log_path, "rb").read()
    document = {
        "format": "flight-events-1",
        "parser": {"id": PARSER_ID, "version": PINNED_VERSION},
        "log": {
            "sha256": "sha256-" + hashlib.sha256(raw).hexdigest(),
            "byteLength": len(raw),
            "format": "dataflash",
        },
        "events": events,
    }
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(document, handle, indent=2, sort_keys=True)
        handle.write("\n")
    print(f"events {len(events)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
