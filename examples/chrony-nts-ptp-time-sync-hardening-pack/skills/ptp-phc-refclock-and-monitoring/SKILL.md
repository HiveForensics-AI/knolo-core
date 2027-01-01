---
name: ptp-phc-refclock-and-monitoring
description: Achieve sub-millisecond clock accuracy using local PTP hardware clocks.
---
# AWS/GCP/Hardware PHC Refclocks & Tracking SLIs

## Operational Guidance
- Attach /dev/ptp0 via refclock PHC /dev/ptp0 poll 0 dpoll -2 offset 0 on cloud VMs (ENA/GCP) or PTP-enabled bare metal for microsecond-grade synchronization.
- Scrape chronyc -c tracking and chronyc -c sources in Prometheus node_exporter/chrony_exporter to alert on unsynchronized stratum 16 states.
