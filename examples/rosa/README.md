# Review a recorded ROS timestamp with ROSA and Knolo

At simulation time 13.35 s, one run has 7.1 cm left to the goal at the
camera and 26.5 cm at the control point. Another run has 2.96 m left at the
control point at exactly the same time. Which sample could a reviewer see
one nanosecond **before** that tick?

This example gives [JPL ROSA](https://github.com/nasa-jpl/rosa) one tool,
`knolo_sample_at`. A host pins a public V5 image, selects one run and clock,
and sets a freshness window. ROSA supplies a topic and the two integer
fields of a [ROS Time](https://docs.ros.org/en/rolling/p/builtin_interfaces/msg/Time.html)
message. Each successful lookup includes the source object ID and image
state root so another reader can recover the exact row.

## Run locally

From the repository root, use Node 20+ for the core build and Python 3.12
in a fresh environment. The script uses the repository's Python package.

```sh
npm ci
npm run build --workspace @knolo/core
python -m venv .venv
. .venv/bin/activate
python -m pip install ./packages/core-python -r examples/rosa/requirements.txt pytest
out="$(mktemp -d)"
node examples/rosa/prepare-fixture.mjs "$out"
python examples/rosa/smoke.py "$out"
python -m pytest -q examples/rosa/test_replay.py
```

After dependency installation, the example runs offline with no model key,
ROS installation or robot. The chat model is scripted. The ROSA executor,
tool registration, TypeScript image writer and Python V5 reader are real.
For the short run at 13.349999999 s, the smoke returns a control gap of
**0.26567065 m** at 13.200000000 s, aged 149,999,999 ns. At 13.350000000 s
the new value is 0.26509441 m.

The small fixture contains original XY distances from two simulated
navigation runs. For each pose we measured the planar distance to that
run's goal from the camera and from a point 20 cm behind it along its
forward axis. The `/evaluation/*` names denote derived metrics. They describe
sample time only. The replay cannot establish when a controller received a
message or what caused it to act.

## Review another recording

Export a small JSON array of public scalar observations, then run
`node examples/rosa/prepare-fixture.mjs "$out" samples.json`. This array records a speed sample.

```json
[
  {
    "run": "bench-2",
    "clock": "sim",
    "topic": "/test/speed",
    "sec": 12,
    "nanosec": 4,
    "value": 0.5,
    "unit": "m/s"
  }
]
```

Start a new run on each clock reset. Keep different clock domains and
timestamp sources separate. Each chunk in the `rosa.scalar.v1` namespace
holds one row. The reader sorts the selected streams once and uses binary
search. Conflicting values at one topic and stamp fail at mount time.
A query before the first sample or on an unseen topic returns `missing`.
Age strictly greater than `max_age_ns` returns `stale`. Neither returns a value.

In the example directory, bind your trusted pins and local tool-calling
model before handing it any questions.

```python
from pathlib import Path

from replay import ReplayROSA, replay_tool

lookup = replay_tool(
    Path("telemetry.v5"),
    sha256=trusted_sha256,
    state_root=trusted_state_root,
    run="bench-2",
    clock="sim",
    max_age_ns=50_000_000,
)
print(lookup.invoke({"topic": "/test/speed", "sec": 12, "nanosec": 4}))
reviewer = ReplayROSA(local_chat_model, lookup)
```

## Boundaries

- The demo trusts a fixture it just built. For shared images, deliver the
  expected SHA-256 and state root through an independent trusted channel.
  The reader checks and mounts the same bytes. A pin establishes image identity.
  Sensor accuracy needs independent verification.
- Use sanitized, public, small images only. This example reads verified
  objects directly into memory. It implements neither policy enforcement
  nor receipts. For permissioned mounts use the
  [MCP server](../../packages/mcp/README.md).
- The ROSA profile uses two version-specific hooks in `jpl-rosa==1.0.11`.
  It replaces the live prompt and exposes only the registered lookup to the
  executor and model. The smoke checks the bound schema. Recheck both hooks
  on upgrade. Run this offline, isolated from physical robots.
