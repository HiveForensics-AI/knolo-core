---
name: batch-highstate-and-test-mode-rollouts
description: Eliminate fleet-wide config outages by running SaltStack highstates in staged batches.
---
# Batched state.apply & Dry-Run Rollout Discipline

## Operational Guidance
- Preview state diffs with salt -G role:web state.apply test=True before executing live changes with -b 10% --batch-wait 10.
- Pin external formula commits and package versions in Pillar maps so routine highstate runs never trigger unscheduled major upgrades.
