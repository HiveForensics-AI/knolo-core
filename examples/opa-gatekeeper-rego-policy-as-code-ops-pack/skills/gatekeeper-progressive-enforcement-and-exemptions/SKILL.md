---
name: gatekeeper-progressive-enforcement-and-exemptions
description: Enforce Kubernetes security policies without breaking control-plane pods.
---
# Gatekeeper Dry-Run/Warn Rollout & System Namespace Exemptions

## Operational Guidance
- Roll out new Gatekeeper Constraints with enforcementAction: dryrun, then warn, and finally deny only after audit violations reach zero.
- Explicitly exempt kube-system and critical admission namespaces in Gatekeeper Config match rules to prevent cluster bootstrap deadlocks.
