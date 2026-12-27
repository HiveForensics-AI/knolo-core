"""Integration checks with real TypeScript V5 images and the Python reader."""

import hashlib
import json
import subprocess
from pathlib import Path

import pytest
from knolo import InvalidKnowledgeImageError, mount_knowledge_image_v5
from pydantic import ValidationError

from replay import replay_tool
from smoke import demo

BUILDER = Path(__file__).with_name("prepare-fixture.mjs")
TOPIC = "/evaluation/control_gap"


def build(directory, rows=None):
    cmd = ["node", str(BUILDER), str(directory)]
    if rows:
        source = directory / "samples.json"
        source.write_text(json.dumps(rows))
        cmd.append(str(source))
    subprocess.run(cmd, check=True)
    pins = json.loads((directory / "pins.json").read_bytes())
    return {
        "path": directory / "telemetry.v5",
        "sha256": pins["sha256"],
        "state_root": pins["stateRoot"],
        "run": "short",
        "clock": "sim",
        "max_age_ns": 150_000_000,
    }


@pytest.fixture(scope="module")
def config(tmp_path_factory):
    return build(tmp_path_factory.mktemp("demo"))


def at(lookup, ns, sec=13, topic=TOPIC):
    return json.loads(lookup.invoke({"topic": topic, "sec": sec, "nanosec": ns}))


def test_host(config):
    demo(config["path"].parent)


def test_boundaries_and_attribution(config):
    lookup = replay_tool(**config)
    before = at(lookup, 349_999_999)
    now = at(lookup, 350_000_000)
    assert before["value"] == 0.26567065 and before["age_ns"] == 149_999_999
    assert now["value"] == 0.26509441 and now["age_ns"] == 0
    assert at(lookup, 350_000_000, topic="/evaluation/lens_gap")["value"] == 0.07100996
    assert at(lookup, 500_000_000)["status"] == "ok"
    image = mount_knowledge_image_v5(config["path"])
    row = next(obj for obj in image.objects if obj.id == now["objectId"])
    assert now["stateRoot"] == image.state_root
    assert json.loads(row.bytes) == {k: now[k] for k in json.loads(row.bytes)}


@pytest.mark.parametrize(
    "topic,ns,status",
    [
        (TOPIC, 199_999_999, "missing"),
        ("/other", 350_000_000, "missing"),
        (TOPIC, 500_000_001, "stale"),
    ],
)
def test_withheld(config, topic, ns, status):
    got = at(replay_tool(**config), ns, topic=topic)
    assert got["status"] == status and "value" not in got


def test_reset_and_clock(tmp_path):
    sample = {
        "run": "short",
        "clock": "sim",
        "topic": TOPIC,
        "sec": 1_800_000_000,
        "nanosec": 999_999_999,
        "value": 1,
        "unit": "m",
    }
    config = build(
        tmp_path,
        [
            sample,
            dict(sample, clock="wall", value=2),
            dict(sample, run="long", value=3),
        ],
    )
    for run, clock, value in [
        ("short", "sim", 1),
        ("short", "wall", 2),
        ("long", "sim", 3),
    ]:
        found = at(
            replay_tool(**dict(config, run=run, clock=clock)), 0, sec=1_800_000_001
        )
        assert found["age_ns"] == 1 and found["value"] == value
    with pytest.raises(ValueError, match="No samples"):
        replay_tool(**dict(config, run="long", clock="wall"))
    with pytest.raises(ValueError, match="Ambiguous"):
        replay_tool(**build(tmp_path, [sample, dict(sample, value=4)]))


@pytest.mark.parametrize(
    "extra",
    [
        {"run": "long"},
        {"nanosec": 10**9},
        {"sec": 2**31},
        {"sec": False},
        {"sec": 13.1},
        {"sec": "13"},
        {"topic": "../raw"},
    ],
)
def test_model_cannot_override_scope_or_coerce_time(config, extra):
    args = {"topic": TOPIC, "sec": 13, "nanosec": 350_000_000}
    with pytest.raises(ValidationError):
        replay_tool(**config).invoke(args | extra)


def test_pins_and_snapshot(tmp_path):
    config = build(tmp_path)
    with pytest.raises(ValueError, match="state root"):
        replay_tool(**dict(config, state_root="sha256-" + "0" * 64))
    lookup = replay_tool(**config)
    config["path"].write_bytes(b"invalid")
    assert at(lookup, 350_000_000)["value"] == 0.26509441
    with pytest.raises(ValueError, match="SHA-256"):
        replay_tool(**config)
    with pytest.raises(InvalidKnowledgeImageError):
        replay_tool(**dict(config, sha256=hashlib.sha256(b"invalid").hexdigest()))
