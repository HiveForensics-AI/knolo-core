---
name: consolidation-budgets-and-do-not-disrupt
description: Pack underutilized nodes automatically without interrupting long-running batch or stateful pods.
---
# Disruption Budgets, Consolidation Policies & Do-Not-Disrupt

## Operational Guidance
- Configure NodePool disruption.budgets (e.g., max 10% nodes or 0 during peak business hours via cron schedule) alongside consolidateAfter windows.
- Annotate uninterruptible training/migration pods with karpenter.sh/do-not-disrupt: true while setting expireAfter to ensure regular OS security patching.
