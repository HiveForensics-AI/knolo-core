---
name: tls-live-migration-and-shared-storage
description: Migrate running VMs across hypervisors cleanly for kernel patching with zero downtime.
---
# Encrypted libvirt Live Migration & Storage Consistency

## Operational Guidance
- Enable libvirtd TLS transport with mutual client/server X.509 certificates and run virsh migrate --live --tls --auto-converge across a dedicated migration VLAN.
- Verify identical CPU feature flags, bridge names, and shared storage paths (NFS/Ceph RBD/iSCSI) on source and target hypervisors before starting maintenance drains.
