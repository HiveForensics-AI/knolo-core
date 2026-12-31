---
name: triggers-cel-validation-and-results-pruning
description: Validate webhook signatures in Tekton Triggers CEL interceptors and archive completed PipelineRuns with Tekton Results.
---
# Webhook HMAC Validation & Tekton Results Etcd Hygiene

## Operational Guidance
- Require GitHub/GitLab webhook HMAC secret verification plus CEL branch/repo allowlists inside Trigger interceptors before instantiating TriggerTemplates.
- Configure Tekton Results with PostgreSQL and a short PipelineRun TTL/pruner (e.g., 24h) so thousands of completed TaskRun pods and YAML objects never exhaust Kubernetes etcd quota.
