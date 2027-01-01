---
name: crossguard-policies-and-automation-ci
description: Enforce cloud guardrails synchronously during preview and up.
---
# CrossGuard Policy Packs & Automation API Preview Gates

## Operational Guidance
- Attach CrossGuard Policy Packs in mandatory enforcement level to block public S3 buckets, unencrypted volumes, or missing cost tags at preview time.
- Use Pulumi refresh checks in nightly CI and review replace diffs carefully to avoid unintended database recreation.
