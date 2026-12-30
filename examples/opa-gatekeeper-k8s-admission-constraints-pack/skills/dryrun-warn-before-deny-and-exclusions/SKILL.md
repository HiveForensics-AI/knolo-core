---
name: dryrun-warn-before-deny-and-exclusions
description: Roll out Gatekeeper Constraints with enforcementAction dryrun/warn first and explicit kube-system exemptions.
---
# Safe Dryrun/Warn Rollouts & System-Namespace Exemptions

## Operational Guidance
- Deploy every new OPA Gatekeeper Constraint with enforcementAction: dryrun or warn first, inspecting audit violation totals across all namespaces for a full sprint before flipping to enforcementAction: deny.
- Configure explicit Config exemptNamespaces (kube-system, gatekeeper-system, CNI/CSI namespaces) and webhook failurePolicy carefully so a Gatekeeper pod restart never deadlocks critical node or control-plane pods.
