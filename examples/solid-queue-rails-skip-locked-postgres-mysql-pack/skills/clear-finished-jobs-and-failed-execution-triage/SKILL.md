---
name: clear-finished-jobs-and-failed-execution-triage
description: Schedule SolidQueue::Job.clear_finished_in_batches and protect Mission Control Jobs with admin authentication.
---
# Finished-Job Batch Pruning & Mission Control Operational Triage

## Operational Guidance
- Schedule a recurring task running SolidQueue::Job.clear_finished_in_batches(sleep_between_batches: 0.3) so finished_at rows are pruned incrementally without locking tables.
- Protect the Mission Control Jobs dashboard behind admin-only authentication and alert when solid_queue_failed_executions or claimed-execution age exceeds SLA thresholds.
