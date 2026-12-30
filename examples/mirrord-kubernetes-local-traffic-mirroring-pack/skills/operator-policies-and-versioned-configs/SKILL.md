---
name: operator-policies-and-versioned-configs
description: Commit team .mirrord/mirrord.json configs and enforce MirrordClusterPolicy limits via mirrord Operator.
---
# Versioned mirrord.json Configs & Cluster Operator Governance

## Operational Guidance
- Commit standardized .mirrord/mirrord.json profiles per service repository defining safe target selectors, env overrides, and filtered steal headers so developers never craft risky ad-hoc CLI flags.
- Deploy the mirrord Operator with MirrordPolicy rules blocking unrestricted traffic stealing, remote file writes, and protected namespace targets while giving developers self-service staging debug access without raw cluster-wide pods/exec RBAC.
