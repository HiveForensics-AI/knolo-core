---
name: multi-framework-integrations-and-metrics
description: Enable Kueue integrations for Job, JobSet, RayJob, and PyTorchJob while alerting on pending queue depth.
---
# Multi-Framework Batch Integrations & Queue Depth Alerting

## Operational Guidance
- Enable Kueue framework integrations explicitly (batch/job, jobset, rayjob, kubeflow.org/pytorchjob) with manageJobsWithoutQueueName=false in production namespaces so system DaemonSets or ad-hoc ops Jobs are never unintentionally suspended.
- Monitor kueue_pending_workloads, kueue_admitted_active_workloads, and quota-reservation latency in Prometheus to decide objectively when cluster GPU capacity needs expansion.
