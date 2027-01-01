---
name: build-profile-and-action-env-stability
description: Prevent silent cache invalidations caused by noisy environment variables.
---
# JSON Build Profiling & Stable --action_env Discipline

## Operational Guidance
- Pass --incompatible_strict_action_env so arbitrary developer shell variables (like PATH or TMPDIR) never bust shared remote cache keys.
- Analyze slow builds with --profile=/tmp/bazel.profile.gz and bazel analyze-profile to identify non-cacheable actions or critical-path bottlenecks.
