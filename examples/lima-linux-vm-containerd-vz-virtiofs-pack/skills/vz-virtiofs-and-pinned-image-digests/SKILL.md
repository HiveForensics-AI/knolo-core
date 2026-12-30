---
name: vz-virtiofs-and-pinned-image-digests
description: Use Apple Virtualization.framework (vmType: vz) with virtiofs and SHA-512 pinned cloud images in Lima.
---
# High-Speed vz + virtiofs Mounts & Checksum-Pinned VM Images

## Operational Guidance
- Select vmType: vz with mountType: virtiofs on Apple Silicon macOS hosts for near-native filesystem throughput and low idle CPU overhead compared to legacy QEMU + reverse-sshfs mounts.
- Pin exact cloud-image URLs together with their verified sha512 digests inside team-shared lima.yaml templates so every developer boots an identical Linux kernel and container runtime baseline.
