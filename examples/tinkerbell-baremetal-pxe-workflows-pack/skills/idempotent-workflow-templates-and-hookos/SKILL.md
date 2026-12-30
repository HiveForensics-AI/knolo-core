---
name: idempotent-workflow-templates-and-hookos
description: Build fast Tinkerbell Workflow Templates using HookOS, image2disk, and checksum-verified OS images.
---
# Checksum-Verified OS Streaming & Idempotent Workflow Templates

## Operational Guidance
- Host immutable compressed OS images (Talos, CoreOS, Ubuntu) on an internal high-bandwidth HTTP/OCI server inside the provisioning VLAN so Tinkerbell HookOS actions (image2disk, writefile, kexec) provision bare-metal servers in 2-4 minutes.
- Keep Tinkerbell Template actions atomic and idempotent (wiping disk signatures cleanly before streaming images and writing Ignition/cloud-init metadata) and pin action container image digests.
