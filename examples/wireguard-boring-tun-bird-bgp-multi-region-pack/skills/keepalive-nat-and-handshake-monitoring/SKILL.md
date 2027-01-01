---
name: keepalive-nat-and-handshake-monitoring
description: Keep NATed peers reachable and detect silent tunnel drops automatically.
---
# NAT PersistentKeepalive & Handshake Freshness Alerts

## Operational Guidance
- Set PersistentKeepalive = 25 only on peers behind stateful NAT/firewalls (leaving static public servers unset to save idle traffic).
- Export wg show all dump metrics to Prometheus and alert when latest_handshake_seconds exceeds 180s on active site-to-site links.
