---
name: rootless-userns-and-seccomp-profiles
description: Combine crun rootless user namespaces with strict seccomp and read-only rootfs defaults.
---
# Rootless User Namespaces & Strict Seccomp Enforcement

## Operational Guidance
- Pair crun with Kubernetes user namespaces (hostUsers: false) and explicit seccompProfile.type: RuntimeDefault (or custom syscall allowlists) so container breakouts land as unmapped unprivileged host UIDs.
- Validate container runtime compatibility in staging when enabling custom seccomp filters or io_uring restrictions, because crun surfaces kernel errno denials cleanly during integration testing.
