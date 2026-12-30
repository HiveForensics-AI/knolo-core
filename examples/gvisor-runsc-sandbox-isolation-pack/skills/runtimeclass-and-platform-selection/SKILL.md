---
name: runtimeclass-and-platform-selection
description: Configure containerd runsc RuntimeClass with systrap on bare-metal/VM nodes for multi-tenant isolation.
---
# gVisor runsc RuntimeClass Setup & Systrap Platform Tuning

## Operational Guidance
- Register containerd-shim-runsc-v1 in containerd and bind untrusted AI code-execution or multi-tenant pods to runtimeClassName: gvisor so syscalls terminate in the user-space Sentry kernel instead of the host Linux kernel.
- Default to --platform=systrap on cloud VMs lacking nested virtualization (or --platform=kvm on bare metal) for significantly lower syscall interception latency than legacy ptrace.
