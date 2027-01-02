from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_rosbag2


def test_rosbag2_guards_overflow_non_dict_and_nan_value_changes() -> None:
    assert extract_rosbag2.bag_us(float("inf")) == 0
    assert extract_rosbag2.bag_us(float("nan")) == 0

    events = extract_rosbag2.collect([None, "bad", {"msgtype": "unknown"}])
    assert events == []

    rows = [
        (10, {"nav_state": float("nan")}),
        (20, {"nav_state": float("nan")}),
        (30, {"nav_state": 2}),
        (40, {"nav_state": 2}),
    ]
    assert extract_rosbag2.value_changes(rows, "nav_state") == [(30, 2)]
