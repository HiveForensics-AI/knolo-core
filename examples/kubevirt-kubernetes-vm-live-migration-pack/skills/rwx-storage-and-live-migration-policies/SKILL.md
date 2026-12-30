---
name: rwx-storage-and-live-migration-policies
description: Configure RWX block volumes, MigrationPolicy bandwidth caps, and evictionStrategy LiveMigrate in KubeVirt.
---
# KubeVirt RWX Block Storage & Safe Live-Migration Policies

## Operational Guidance
- Provision VM root and data disks via CDI DataVolumes on ReadWriteMany (RWX) block-mode storage classes (Ceph RBD, Longhorn, OpenEBS) and set evictionStrategy: LiveMigrate so node drains migrate VMs without downtime.
- Define KubeVirt MigrationPolicy limits (bandwidthPerMigration, allowAutoConverge: true, allowPostCopy: false by default) so concurrent node drains do not saturate east-west cluster network links.
