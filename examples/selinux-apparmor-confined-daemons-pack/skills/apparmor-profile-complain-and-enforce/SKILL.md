---
name: apparmor-profile-complain-and-enforce
description: Confine Ubuntu/Debian services and containers with AppArmor profiles iteratively tested in complain mode before switching to enforce.
---
# AppArmor Profile Lifecycle

## Confinement Operations
- Develop AppArmor profiles in `complain` mode (`aa-complain`), exercise every normal code path, refine with `aa-logprof` using minimal `abstractions/*` includes, then switch to `aa-enforce`.
- Verify active confinement after reloads via `aa-status` and keep custom local overrides in `/etc/apparmor.d/local/*` so OS package upgrades never clobber rules.
- Apply custom AppArmor profiles explicitly in Kubernetes pods via `securityContext.appArmorProfile`.
