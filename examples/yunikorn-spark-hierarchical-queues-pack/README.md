# Apache YuniKorn Hierarchical Queue Scheduling, Spark Gang Placeholders & Preemption Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache YuniKorn hierarchical capacity queues, Spark driver/executor gang placeholders, and state-aware sorting.

## Included Skills
- `hierarchical-queues-and-placement-rules` - YuniKorn Hierarchical Queues & Automated Placement Rules
- `spark-gang-placeholders-and-timeouts` - Spark Gang Placeholders & Reservation Timeout Tuning
- `admission-controller-and-preemption-fences` - Preemption Fences & Admission Controller Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 769efed578c7f40b204150379e07cda5998a0e7880a79019086565e6d4bdf022`)
- Verified `stateRoot`: `sha256-095d38c744e475bbb7642d404697c18267f6a74c6144b9599b4a10f19df4d9c5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/yunikorn-spark-hierarchical-queues-pack/build.mjs
node examples/yunikorn-spark-hierarchical-queues-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
