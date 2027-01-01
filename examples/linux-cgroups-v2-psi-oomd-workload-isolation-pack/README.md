# Linux cgroups v2 Unified Hierarchy, PSI Pressure Alerts, systemd-oomd & IO Weighting Pack

Original Apache-2.0 engineering runbook covering cgroups v2 MemoryHigh throttling, CPU/IO weight isolation, Pressure Stall Information (PSI) metrics, and systemd-oomd.

## Included Skills
- `memoryhigh-throttling-and-oomd` - MemoryHigh Soft Throttling & systemd-oomd Early Recovery
- `psi-pressure-metrics-and-cpu-io-weights` - PSI (CPU/Memory/IO) Stall Monitoring & IOWeight Isolation
- `delegated-slices-and-pidsmax-guards` - Slice Hierarchy Governance & TasksMax Fork-Bomb Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a6e5bbb30b153dbb53b2b3abe1c9131eac6415b07bf4e8dc50dc43305cb7b501`)
- Verified `stateRoot`: `sha256-d1f4f4a60bf00e88f405e8d193ac3bd30bd9b05cb1c6ec4f32c494c243894b23`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-cgroups-v2-psi-oomd-workload-isolation-pack/build.mjs
node examples/linux-cgroups-v2-psi-oomd-workload-isolation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
