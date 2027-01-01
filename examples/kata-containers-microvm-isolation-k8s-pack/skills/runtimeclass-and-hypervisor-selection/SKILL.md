---
name: runtimeclass-and-hypervisor-selection
description: Run untrusted multi-tenant code and AI agent sandboxes inside hardware-virtualized Kata MicroVMs.
---
# Kubernetes RuntimeClass & Cloud-Hypervisor/QEMU Selection

## Operational Guidance
- Expose kata-clh (Cloud-Hypervisor) or kata-qemu via dedicated Kubernetes RuntimeClass objects with nodeSelector targeting bare-metal or nested-virt enabled worker pools.
- Keep host kernel KVM modules verified and disable unnecessary guest devices in configuration.toml to minimize microVM attack surface and boot time.
