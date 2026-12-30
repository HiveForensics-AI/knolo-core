---
name: preemption-and-workload-priority-classes
description: Define deterministic Kueue WorkloadPriorityClasses and reclaimWithinCohort preemption policies.
---
# Deterministic Preemption & WorkloadPriorityClass Guardrails

## Operational Guidance
- Assign explicit WorkloadPriorityClasses (interactive-eval, scheduled-train, exploratory-sweep) and set reclaimWithinCohort=Any alongside withinClusterQueue=LowerPriority so owning teams immediately reclaim nominal GPUs from low-priority borrowers.
- Pair preemptible Kueue jobs with checkpointing and waitForPodsReady timeouts so preempted distributed training jobs release all gang-scheduled pods cleanly instead of holding half-allocated GPUs.
