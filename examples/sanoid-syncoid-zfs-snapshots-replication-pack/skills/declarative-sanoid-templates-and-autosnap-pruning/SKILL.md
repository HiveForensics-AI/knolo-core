---
name: declarative-sanoid-templates-and-autosnap-pruning
description: Separate Sanoid snapshot retention templates across primary production hosts and offsite backup targets.
---
# Declarative Sanoid Retention Policies & Pool Headroom

## Operational Guidance
- Define distinct [template_production] (short local retention, autosnap=yes, autoprune=yes) and [template_backup] (long offsite retention, autosnap=no, autoprune=yes) stanzas in /etc/sanoid/sanoid.conf so primaries stay below 80% ZFS pool capacity.
- Run sanoid --cron via systemd timers with locking enabled and monitor sanoid --monitor-snapshots and --monitor-health for stale snapshots or degraded vdevs.
