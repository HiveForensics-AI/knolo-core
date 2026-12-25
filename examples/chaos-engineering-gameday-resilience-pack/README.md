# Chaos Engineering Steady-State Hypotheses, Blast-Radius Abort & GameDay Runbooks Knowledge Pack

Structured fault-injection methodology covering steady-state SLO verification, bounded blast radius, automatic abort switches, and GameDay action tracking.

## Included Skills
- `chaos-steady-state-hypothesis-and-abort` - Steady-State Hypotheses, Automated Abort Conditions & Blast-Radius Bounds
- `chaos-failure-modes-and-dependency-degradation` - High-Value Fault Catalog: Latency Injection, DNS Blackholes & Graceful Fallbacks
- `chaos-gameday-execution-and-remediation` - GameDay Roles, Observation Timelines & Tracked Resilience Tickets

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ef05f628f8fc789330fd88a28870c1bfc1c37aa5eb9e7a7124f3668b4cdb2699`)
- Verified `stateRoot`: `sha256-49c0169fae9b12a7ffde4322c6564d63b5e1643865f4c33c97a77cc02fa30fef`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/chaos-engineering-gameday-resilience-pack/build.mjs
node examples/chaos-engineering-gameday-resilience-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
