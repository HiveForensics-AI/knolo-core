---
name: chrony-slewing-and-stratum-redundancy
description: Keep distributed database timestamps monotonic in Chrony by limiting makestep to boot time, using >=4 independent sources, and disabling conflicting systemd-timesyncd.
---
# Chrony Clock Discipline & Monotonicity

## NTP Standards
- Run `chrony` with `makestep 1.0 3` (step only during the first 3 boot updates, then strictly **slew** smoothly) so live databases, TLS caches, and distributed leases never experience backward wall-clock jumps.
- Configure at least **4 independent NTP sources** (or cloud link-local hardware clocks like AWS `169.254.169.123` / GCP `metadata.google.internal`) using `iburst` and NTS (`nts`) where supported, and ensure `systemd-timesyncd` is masked so two daemons never fight over `adjtimex`.
- Never mix leap-smearing NTP servers (Google/AWS) with non-smearing `pool.ntp.org` servers on the same host—mixing them causes up to 500ms split-brain skew during leap seconds.
