---
name: deterministic-synthesis-and-snapshot-tests
description: Keep cdk8s synth 100% deterministic and protect refactors with unit assertions and golden YAML snapshots.
---
# Deterministic Synthesis & Construct Unit/Snapshot Testing

## Operational Guidance
- Never read current timestamps, random UUIDs, or live cluster state inside cdk8s Chart constructors so repeated cdk8s synth invocations produce byte-identical YAML diffs in Git.
- Test every platform Construct with cdk8s Testing.synth(chart) unit assertions (verifying seccomp profiles, PDB counts, and anti-affinity rules) alongside golden snapshot tests in CI.
