---
name: gradual-rollout-stickiness-and-variants
description: Prevent user experience flickering during percentage ramps using stable stickiness keys and parent feature dependencies.
---
# Gradual Rollout Stickiness, GroupId Seeds & Dependent Features

## Deterministic Ramp-Ups
- Pin `stickiness` to an immutable `userId` or `orgId` (never `random`) so ramping a rollout from 10% to 50% monotonically adds new users without flipping existing enabled users off.
- Use Unleash Feature Dependencies (`parent` -> `child` toggle) instead of hand-coding nested `if (isEnabled(a) && isEnabled(b))` branches across services.
