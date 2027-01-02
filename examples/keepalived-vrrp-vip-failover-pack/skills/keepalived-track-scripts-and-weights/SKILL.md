---
name: keepalived-track-scripts-and-weights
description: Avoid false Keepalived failovers and root script exploits by bounding vrrp_script timeouts, setting enable_script_security, and tuning fall/rise.
---
# Health-Check Track Scripts & Security Isolation

## Script Hygiene
- Always enable `global_defs { enable_script_security; script_user keepalived_script; }` so `vrrp_script` binaries never run as root or from world-writable directories.
- Enforce `timeout < interval` with explicit `fall 2` and `rise 3` counters so a single 200ms GC pause does not drop the VIP; size negative `weight` larger than the priority gap between master and backup.
- Keep health scripts fast and local (e.g. `killall -0 haproxy` or local Unix socket check) rather than calling remote databases.
