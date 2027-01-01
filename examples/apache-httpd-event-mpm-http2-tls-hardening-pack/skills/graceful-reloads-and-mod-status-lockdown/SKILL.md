---
name: graceful-reloads-and-mod-status-lockdown
description: Validate configs before reloading and keep server-status restricted to loopback.
---
# apachectl configtest, Graceful Reloads & mod_status Isolation

## Operational Guidance
- Always run apachectl configtest (httpd -t) before apachectl graceful so active downloads and API requests finish cleanly.
- Restrict /server-status to Require local so Prometheus apache_exporter can scrape BusyWorkers and IdleWorkers without exposing live request URLs publicly.
