---
name: daemon-json-log-rotation-and-live-restore
description: Prevent unbounded json-file logs from crashing Docker hosts and upgrade dockerd cleanly.
---
# daemon.json Log Rotation & Live-Restore Upgrades

## Operational Guidance
- Configure /etc/docker/daemon.json with log-driver local (or json-file with max-size 50m and max-file 3) and live-restore: true so dockerd restarts do not kill running containers.
- Disable icc (inter-container communication) on the default bridge and isolate services onto user-defined Compose networks.
