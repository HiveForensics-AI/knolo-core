---
name: spicerevisionrecord1
description: SPICE transient comparison synthetic record 1.
---

# SPICE transient comparison | spicerevisionrecord1 | stale model revision

Compare transient samples from zero at the same temperature and model revision. Require a positive integer nanosecond step dividing the reference step and coverage through the reference stop. No interpolation. Missing data yields hold. Synthetic training data only.

Baseline: {"model": "FJ7-r3", "tempC": 25, "analysis": "TRAN", "stepNs": 2, "stopNs": 500}

Record: {"id": "spicerevisionrecord1", "revision": "r1", "model": "FJ7-r2", "tempC": 25, "analysis": "TRAN", "stepNs": 2, "stopNs": 500}
