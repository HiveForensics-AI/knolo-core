---
name: binary-provenance-and-fleet-observability
description: Verify signed youki release checksums and monitor containerd shim/runtime error metrics across nodes.
---
# Release Checksum Verification & Runtime Error Observability

## Operational Guidance
- Bake verified youki binaries (validated by SHA-256 checksum and reproducible build provenance) into immutable node images instead of downloading binaries ad hoc on boot.
- Alert on kubelet container_runtime_cri_errors_total and containerd shim crash counts per RuntimeClass so any kernel-specific edge case triggers automatic rollback to the default handler.
