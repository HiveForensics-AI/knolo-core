---
name: rootless-containerd-and-rosetta-emulation
description: Run rootless containerd/nerdctl inside Lima with Rosetta 2 x86_64 emulation and bounded disk/RAM sizing.
---
# Rootless containerd, Rosetta 2 Emulation & Disk Sizing

## Operational Guidance
- Enable vmOpts.vz.rosetta.enabled=true on Apple Silicon when running occasional linux/amd64 test containers inside Lima for dramatically faster emulation than QEMU binfmt.
- Size Lima disk and memory explicitly in lima.yaml, wire DOCKER_HOST or nerdctl.lima cleanly via limactl shell, and back up/prune unused containerd snapshots periodically to keep sparse VM disk images compact.
