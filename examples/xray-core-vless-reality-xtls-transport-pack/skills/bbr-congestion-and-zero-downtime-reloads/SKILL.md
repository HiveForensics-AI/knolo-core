---
name: bbr-congestion-and-zero-downtime-reloads
description: Enable Linux TCP BBR congestion control, pin Xray release binaries, and test configs with xray run -test.
---
# TCP BBR Tuning, Preflight Testing & systemd Sandboxing

## Operational Guidance
- Enable net.core.default_qdisc=fq and net.ipv4.tcp_congestion_control=bbr on Linux relays and run xray run -test -c config.json before restarting the systemd service.
- Run Xray as an unprivileged service user with CAP_NET_BIND_SERVICE only, chmod 0600 on config.json, and automated geoip/geosite database integrity checks.
