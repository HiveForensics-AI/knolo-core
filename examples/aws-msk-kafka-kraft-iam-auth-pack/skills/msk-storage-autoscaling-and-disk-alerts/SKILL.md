---
name: msk-storage-autoscaling-and-disk-alerts
description: Prevent AWS MSK broker crash loops from full EBS volumes by configuring storage auto-scaling below 60% and paging on KafkaDataLogsDiskUsed.
---
# MSK Storage Auto-Scaling & Disk Protection

## Capacity Safety
- Remember AWS MSK EBS storage auto-scaling enforces a **6-hour cooldown** between expansions—set the target trigger conservatively at `50–60%` utilization (never 80%) with a generous `MaxCapacity`, and alert via CloudWatch whenever `KafkaDataLogsDiskUsed > 70%`.
- Configure explicit `retention.bytes` alongside `retention.ms` on high-volume topics so a sudden upstream retry storm cannot fill all broker disks inside the 6-hour cooldown window.
- Use **Tiered Storage** (`remote.storage.enable=true`) for long-retention compliance/replay topics instead of paying for multi-terabyte GP3 EBS volumes.
