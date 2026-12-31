---
name: worker-baggageclaim-overlay-and-gc-monitoring
description: Run Concourse workers on overlay/btrfs drivers with automated volume GC monitoring and graceful land/retire.
---
# Worker Volume Garbage Collection & Graceful Land/Retire

## Operational Guidance
- Monitor concourse_workers_containers and concourse_workers_volumes alongside disk space on baggageclaim volumes, tuning CONCOURSE_GC_INTERVAL and container placement strategies (volume-locality or fewest-build-containers).
- Always drain workers before kernel or node upgrades with fly land-worker (or retire-worker on termination) so in-flight build tasks finish cleanly without breaking pipelines.
