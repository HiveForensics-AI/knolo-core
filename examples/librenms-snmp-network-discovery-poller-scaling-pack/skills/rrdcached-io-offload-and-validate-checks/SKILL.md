---
name: rrdcached-io-offload-and-validate-checks
description: Enable RRDcached with tuned write buffers to eliminate disk IOPS bottlenecks and run ./validate.php after updates.
---
# RRDcached IOPS Relief & Post-Update Health Validation

## Operational Guidance
- Configure rrdcached with write timeout (-w 1800) and flush jitter (-z 1800) on SSD/NVMe storage so thousands of interface RRD updates coalesce cleanly without saturating random write IOPS.
- Run ./validate.php and ./daily.sh checks regularly to verify MariaDB strict mode, PHP timezone alignment, fping permissions, and clean poller completion.
