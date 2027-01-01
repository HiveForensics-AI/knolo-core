# Slurm HPC Workload Manager, cgroup v2 GPU GRES, FairShare QoS & slurmdbd Accounting Pack

Original Apache-2.0 engineering runbook covering Slurm slurmctld HA, cgroup v2 GPU isolation, FairTree QoS scheduling, MUNGE key hygiene, and slurmdbd accounting.

## Included Skills
- `cgroup-v2-gpu-gres-isolation` - cgroup v2 Memory/CPU & GPU GRES Isolation
- `fairtree-qos-and-backfill-scheduling` - FairTree Multi-Factor Priority, QoS & Backfill Tuning
- `munge-ha-slurmctld-and-slurmdbd-hygiene` - MUNGE Auth, HA slurmctld & slurmdbd Database Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8a622afc3a9c05e76739dd2ca293707ae49e7bf5fa94afa4daf1c5227df0bcdc`)
- Verified `stateRoot`: `sha256-cc17c94a6c931186c404b75ae6341d52c4abea3d9b076729ce3c561fbfb985c0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/slurm-hpc-workload-manager-gres-fairshare-pack/build.mjs
node examples/slurm-hpc-workload-manager-gres-fairshare-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
