from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_ulog


class _BatteryDataset:
    name = "battery_status"

    def __init__(self, stamps, remaining):
        self.data = {"timestamp": stamps, "remaining": remaining}


class _StatusDataset:
    name = "vehicle_status"

    def __init__(self, pairs):
        self._pairs = pairs
        self.data = {"arming_state": [], "failsafe": []}

    def list_value_changes(self, _field):
        return self._pairs


def test_battery_changes_ignores_nan_and_inf_without_resetting_hysteresis() -> None:
    ds = _BatteryDataset(
        [100, 200, 300, 400, "bad"],
        [0.15, float("nan"), float("inf"), 0.10, 0.05],
    )
    events = extract_ulog.battery_changes(ds)
    assert len(events) == 1
    assert events[0]["timestampUs"] == 100


def test_changes_and_flag_edges_skip_invalid_entries() -> None:
    ds = _StatusDataset([(100, "bad"), ("bad_ts", 2), (200, 2)])
    assert len(extract_ulog.changes(ds, "arming_state", "arming", extract_ulog.arming_text)) == 1
    assert len(extract_ulog.flag_edges(ds, "failsafe", "failsafe-assert", "failsafe-clear", {"name": "failsafe"})) == 1
    assert extract_ulog.token_ok(None) is False  # type: ignore[arg-type]
    assert extract_ulog.token_of(None) == "failsafe"  # type: ignore[arg-type]
    assert math.isfinite(0.15)
