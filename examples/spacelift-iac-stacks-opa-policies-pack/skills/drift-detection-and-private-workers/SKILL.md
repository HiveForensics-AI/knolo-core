---
name: drift-detection-and-private-workers
description: Schedule Spacelift drift detection (alert-only on prod) and isolate private VPC stacks onto dedicated workers.
---
# Scheduled Drift Detection & Private Worker Pool Isolation

## Operational Guidance
- Enable Spacelift scheduled drift detection with reconcile=false on production stacks so out-of-band console edits trigger immediate Slack/PagerDuty alerts for human review instead of unexpected auto-applies.
- Route stacks managing private databases or internal Kubernetes clusters onto dedicated self-hosted Spacelift Worker Pools inside private subnets with autoscaling and ephemeral build containers.
