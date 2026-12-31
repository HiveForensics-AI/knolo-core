---
name: snmpv3-authpriv-and-dispatcher-poller-scaling
description: Standardize on SNMPv3 authPriv credentials and run LibreNMS Dispatcher Service with distributed pollers.
---
# SNMPv3 Hardening & Distributed Poller Scaling

## Operational Guidance
- Replace plaintext SNMPv2c community strings with SNMPv3 authPriv (SHA-256 + AES) scoped to dedicated monitoring ACLs on routers, switches, and firewalls.
- Switch from legacy cron polling to the LibreNMS Python Dispatcher Service backed by Redis locking, adding regional poller groups so every 5-minute poll cycle finishes comfortably under 180 seconds.
