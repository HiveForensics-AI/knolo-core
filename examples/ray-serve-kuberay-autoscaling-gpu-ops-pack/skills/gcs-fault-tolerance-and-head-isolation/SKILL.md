---
name: gcs-fault-tolerance-and-head-isolation
description: Prevent Ray head node OOMs from tearing down active serving deployments.
---
# GCS External Redis Fault Tolerance & Head-Node Protection

## Operational Guidance
- Enable KubeRay GCS fault tolerance backed by external HA Redis and set num-cpus: 0 on the head pod so heavy worker tasks never schedule onto the control plane.
- Mount local NVMe /tmp/ray/session_* volumes for object store spilling and pin Ray versions identically across head, worker, and client images.
