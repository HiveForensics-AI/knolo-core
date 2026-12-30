---
name: workflow-ttl-and-retry-guardrails
description: Configure Argo Workflow podGC/TTL policies and per-step memory/GPU requests in Kubeflow Pipelines.
---
# Argo PodGC Cleanup & GPU Step Resource Guardrails

## Operational Guidance
- Set explicit CPU, memory, and nvidia.com/gpu requests/limits plus set_retry(num_retries=2) on KFP component tasks so OOM kills or Spot node preemptions recover cleanly without stalling the whole pipeline.
- Enable Argo Workflow ttlStrategy and podGC (OnWorkflowCompletion or OnPodSuccess) in the Kubeflow Pipelines backend so thousands of completed ML pods do not accumulate and degrade Kubernetes etcd performance.
