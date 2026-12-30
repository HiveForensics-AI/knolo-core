---
name: throttled-vql-hunts-and-staging-testing
description: Test custom Velociraptor VQL artifacts on canary hosts and enforce ops_per_second/cpu_limit caps on fleet hunts.
---
# Resource-Throttled VQL Hunts & Canary Artifact Validation

## Operational Guidance
- Always test new or modified Velociraptor VQL artifacts against a small labeled canary group first, inspecting execution time, RAM, and uploaded byte volume before scheduling a fleet-wide hunt.
- Set explicit hunt resource limits (cpu_limit, iops_limit, max_rows, max_upload_bytes, expiry) and label-scoped matchers so a broad YARA or disk-glob artifact never spikes production server CPU or fills the server datastore.
