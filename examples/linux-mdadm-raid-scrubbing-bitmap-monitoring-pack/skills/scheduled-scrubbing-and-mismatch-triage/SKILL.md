---
name: scheduled-scrubbing-and-mismatch-triage
description: Detect silent bit-rot and latent bad sectors before a second disk fails during rebuild.
---
# Monthly Array Scrubbing & mismatch_cnt Triage

## Operational Guidance
- Schedule monthly check passes (echo check > /sys/block/md0/md/sync_action) paired with smartd short/long self-tests and temperature alerts.
- Understand that small non-zero mismatch_cnt values can occur on RAID1/10 swap partitions, whereas growing mismatch_cnt on RAID5/6 requires immediate SMART/dmesg investigation.
