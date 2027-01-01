---
name: thin-pool-metadata-and-autoextend-safety
description: Prevent catastrophic thin-pool read-only lockups when metadata LVs reach 100%.
---
# Thin-Pool Metadata Sizing & dmeventd Autoextend

## Operational Guidance
- Enable dmeventd monitoring and set thin_pool_autoextend_threshold = 75 and thin_pool_autoextend_percent = 20 in /etc/lvm/lvm.conf so LVM2 extends both data and metadata LVs before exhaustion.
- Monitor Data% and Meta% via lvs -a -o +metadata_percent and leave spare unallocated extents inside every Volume Group for emergency metadata extension.
