---
name: munge-ha-slurmctld-and-slurmdbd-hygiene
description: Keep cluster authentication synchronized and protect the accounting database from bloat.
---
# MUNGE Auth, HA slurmctld & slurmdbd Database Hygiene

## Operational Guidance
- Enforce NTP/Chrony clock sync across all nodes and protect /etc/munge/munge.key with 0400 munge:munge permissions; enable backup SlurmctldHost on shared StateSaveLocation.
- Configure PurgeJobAfter / PurgeStepAfter in slurmdbd.conf and back up the MariaDB accounting database before any major Slurm upgrade.
