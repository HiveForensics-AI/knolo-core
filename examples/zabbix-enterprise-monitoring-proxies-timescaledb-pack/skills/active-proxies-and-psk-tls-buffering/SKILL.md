---
name: active-proxies-and-psk-tls-buffering
description: Offload SNMP/ICMP/agent polling onto Zabbix Active Proxies with TLS PSK and local SQLite/DB buffering.
---
# Distributed Active Proxies, TLS PSK & Outage Buffering

## Operational Guidance
- Deploy Zabbix Proxies in each remote VPC/datacenter using TLS PSK/certificate authentication and tuned ProxyOfflineBuffer/ProxyLocalBuffer so network outages buffer metrics locally without data gaps.
- Prefer Zabbix Agent 2 Active checks over Passive checks for ephemeral cloud and Kubernetes hosts so monitoring scales cleanly through NAT and reduces Server poller contention.
