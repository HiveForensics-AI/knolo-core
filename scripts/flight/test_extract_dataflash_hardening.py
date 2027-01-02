from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_dataflash


def test_dataflash_ignores_nan_inf_battery_and_overflow_timestamps() -> None:
    messages = [
        {"type": "BAT", "TimeUS": 100, "Inst": 0, "RemPct": 15.0},
        {"type": "BAT", "TimeUS": 200, "Inst": 0, "RemPct": float("nan")},
        {"type": "BAT", "TimeUS": 300, "Inst": 0, "RemPct": float("inf")},
        {"type": "BAT", "TimeUS": 400, "Inst": 0, "RemPct": 12.0},
        {"type": "ARM", "TimeUS": float("inf"), "ArmState": 1},
        {"type": "MODE", "TimeUS": 500, "Mode": float("inf")},
    ]
    events = extract_dataflash.collect(messages)
    assert len(events) == 1
    assert events[0]["kind"] == "battery-threshold"
    assert events[0]["timestampUs"] == 100
