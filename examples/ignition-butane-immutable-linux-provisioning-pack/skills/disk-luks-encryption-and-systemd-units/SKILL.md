---
name: disk-luks-encryption-and-systemd-units
description: Provision encrypted /var data partitions with LUKS/TPM2 and ship services as declarative systemd Quadlets.
---
# TPM2/Tang LUKS Disk Encryption & Declarative Systemd Units

## Operational Guidance
- Separate persistent /var container/database storage onto dedicated partitions or secondary disks encrypted with LUKS (bound to TPM2 or Tang/Clevis NBDE) inside Butane storage.luks blocks.
- Run host services as unprivileged Podman Quadlet .container units or hardened systemd services defined in Butane rather than SSHing into immutable nodes to install ad-hoc packages.
