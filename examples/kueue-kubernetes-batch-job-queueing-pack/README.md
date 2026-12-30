# Kubernetes Kueue Multi-Tenant Batch Queueing, Cohort Borrowing & Preemption Policies Knowledge Pack

Original Apache-2.0 engineering runbook covering Kueue ClusterQueue/LocalQueue quotas, Cohort fair-sharing borrowing, workload preemption rules, and GPU topology awareness.

## Included Skills
- `clusterqueue-cohorts-and-fair-sharing` - Kueue ClusterQueues, LocalQueues & Cohort Borrowing Limits
- `preemption-and-workload-priority-classes` - Deterministic Preemption & WorkloadPriorityClass Guardrails
- `multi-framework-integrations-and-metrics` - Multi-Framework Batch Integrations & Queue Depth Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e556f986987499c4e69a5a074d825890ef5927274d6dac2156460786caadc579`)
- Verified `stateRoot`: `sha256-33603654d45b0d0b7ee5aab3134a69c2c3c78147170a57c6252dd6b6040852f0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kueue-kubernetes-batch-job-queueing-pack/build.mjs
node examples/kueue-kubernetes-batch-job-queueing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
