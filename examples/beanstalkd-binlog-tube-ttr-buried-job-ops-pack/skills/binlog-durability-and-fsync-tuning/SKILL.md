---
name: binlog-durability-and-fsync-tuning
description: Prevent in-flight job loss across host reboots using Beanstalkd append-only binlogs.
---
# WAL Binlog Persistence & Safe Restart Recovery

## Operational Guidance
- Start beanstalkd with -b /var/lib/beanstalkd/binlog and calibrated -f fsync intervals (e.g., 50ms or 0 for strict sync) on persistent storage.
- Monitor binlog disk utilization and ensure -z max-job-size stays compact (storing large payloads in S3/DB and queuing only references).
