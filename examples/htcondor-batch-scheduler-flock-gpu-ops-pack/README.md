# HTCondor High-Throughput Batch Scheduler, IDTOKENS Security, GPU Slots & DAGMan Ops Pack

Original Apache-2.0 engineering runbook covering HTCondor dynamic partitionable slots, IDTOKENS authentication, DAGMan workflow recovery, and condor_q/condor_status triage.

## Included Skills
- `idtokens-security-and-daemon-roles` - IDTOKENS Strong Auth & Central Manager Role Separation
- `partitionable-slots-and-gpu-discovery` - Partitionable Dynamic Slots & Automated GPU Allocation
- `dagman-rescue-dags-and-queue-hygiene` - DAGMan Rescue Workflows & Schedd Spool Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d6d97e9ea60696a85bb5eea5a0edcdb0543158f30c8330a2edd1b19995b16d60`)
- Verified `stateRoot`: `sha256-17dd7ca7135518e95f321da42daa8b6505576d59670aa1ebd8023c52e87d44aa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/htcondor-batch-scheduler-flock-gpu-ops-pack/build.mjs
node examples/htcondor-batch-scheduler-flock-gpu-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
