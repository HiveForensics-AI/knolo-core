---
name: track-scripts-and-nonlocal-bind
description: Tie VIP ownership strictly to real proxy/database health.
---
# Least-Privilege Health Track Scripts & ip_nonlocal_bind

## Operational Guidance
- Set net.ipv4.ip_nonlocal_bind = 1 so HAProxy/NGINX can bind to the floating VIP even on standby nodes, and run lightweight vrrp_script checks with explicit fall/rise thresholds and script_user.
- Monitor VRRP state transitions via notify scripts emitting Prometheus/alert events so silent failovers never go unnoticed.
