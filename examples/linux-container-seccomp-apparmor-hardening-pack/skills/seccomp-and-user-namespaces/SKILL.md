---
name: seccomp-and-user-namespaces
description: Apply RuntimeDefault or custom seccomp profiles and isolate container UIDs with Kubernetes user namespaces.
---
# Seccomp Syscall Filtering & Linux User Namespace Remapping

## Kernel Attack-Surface Reduction
- Set `securityContext.seccompProfile.type: RuntimeDefault` (`seccomp`) cluster-wide at minimum, and audit custom seccomp profiles via `SCMP_ACT_LOG` in staging before switching to `SCMP_ACT_ERRNO`.
- Enable Kubernetes `hostUsers: false` (Linux user namespaces) on compatible kernels so even a compromised container UID 0 maps to an unprivileged high UID on the host.
