---
name: queued-tracking-redis-and-geoip-updates
description: Absorb traffic spikes smoothly and keep MaxMind/DB-IP location tables fresh.
---
# QueuedTracking with Redis & GeoIP2 DB Automation

## Operational Guidance
- Enable the Matomo QueuedTracking plugin backed by Redis on high-QPS sites so tracking beacons return 204 immediately and batch-insert into MariaDB asynchronously.
- Automate monthly DB-IP/MaxMind GeoIP2 database downloads and lock down config/config.ini.php and matomo.php behind WAF rate limits.
