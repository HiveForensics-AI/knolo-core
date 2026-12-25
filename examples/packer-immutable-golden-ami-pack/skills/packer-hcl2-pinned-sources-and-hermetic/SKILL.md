---
name: packer-hcl2-pinned-sources-and-hermetic
description: Build reproducible Packer golden images by pinning base AMI filters, stripping build credentials, and cleaning machine-id state.
---
# Packer HCL2 Reproducible Golden Image Builds

## Build Hygiene
- Write templates in HCL2 (`*.pkr.hcl`) with `packer init` locking plugin versions in `.pkr.hcl` required_plugins blocks.
- Never bake runtime secrets, SSH authorized keys, or `.git` credentials into `packer` images; scrub `/etc/machine-id`, SSH host keys, cloud-init caches, and temporary package caches in the final cleanup provisioner.
- Record git SHA, base AMI ID, build timestamp, and package manifest into image tags and `packer-manifest.json`.
