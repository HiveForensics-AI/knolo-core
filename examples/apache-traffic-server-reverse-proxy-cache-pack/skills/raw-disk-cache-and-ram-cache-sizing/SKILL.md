---
name: raw-disk-cache-and-ram-cache-sizing
description: Configure ATS storage.config on dedicated raw block devices to eliminate filesystem overhead.
---
# Raw Partition Cache, Volume Striping & RAM Cache Tuning

## Operational Guidance
- Assign raw partitions or NVMe namespaces in storage.config with udev ownership set to the trafficserver user and size proxy.config.cache.ram_cache.size to hold the hot working set.
- Keep average_object_size calibrated to real asset distribution so the ATS directory table neither wastes RAM nor evicts entries prematurely.
