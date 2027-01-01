---
name: hcl2-golden-images-and-goss-verification
description: Bake hardened OS images deterministically instead of mutating live VMs.
---
# Immutable HCL2 Builds & Pre-Publish Goss/InSpec Verification

## Operational Guidance
- Define Packer templates in HCL2 with pinned base image filters, run Ansible/CIS hardening provisioners, and gate image publication on a Goss or InSpec test suite before AMI/image registration.
- Clean SSH host keys, machine-id, cloud-init state, and shell history in a final sysprep provisioner so cloned instances generate unique cryptographic identities on first boot.
