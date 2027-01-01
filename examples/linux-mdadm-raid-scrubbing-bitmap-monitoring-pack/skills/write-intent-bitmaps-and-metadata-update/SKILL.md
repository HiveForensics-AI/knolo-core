---
name: write-intent-bitmaps-and-metadata-update
description: Cut dirty-array resync times from hours to seconds and ensure boot-time assembly never stalls.
---
# Internal Write-Intent Bitmaps & mdadm.conf Persistence

## Operational Guidance
- Enable internal write-intent bitmaps (--bitmap=internal) on multi-terabyte RAID1/RAID10/RAID6 arrays so brief disk drops or power losses resync only dirty regions.
- Regenerate /etc/mdadm/mdadm.conf via mdadm --detail --scan and run update-initramfs -u after every array creation or reshape so initrd boots cleanly.
