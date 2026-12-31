---
name: retention-dat-and-check-result-tuning
description: Back up Nagios object configs + retention.dat and tune max_concurrent_checks and check_result_path on tmpfs.
---
# State Retention Backups & tmpfs Check-Result Throughput

## Operational Guidance
- Mount check_result_path on a small RAM-backed tmpfs and tune use_large_installation_tweaks=1 on dense Nagios servers to avoid spool-directory disk IOPS bottlenecks.
- Version all object templates in Git and back up var/retention.dat + var/archives/ so scheduled downtimes, acknowledgments, and SLA availability reports survive rebuilds.
