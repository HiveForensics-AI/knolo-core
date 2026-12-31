---
name: master-satellite-agent-pki-zone-hierarchy
description: Structure Icinga 2 into HA Masters and regional Satellites using automated PKI certificate signing and top-down config sync.
---
# Icinga 2 PKI Zone Hierarchy & Top-Down Config Sync

## Operational Guidance
- Use top-down command-endpoint configuration synced from an HA pair of Icinga 2 Masters to regional Satellites so remote VPCs buffer check results locally during WAN splits and avoid duplicate alerts.
- Issue per-agent TLS certificates via icinga2 pki ticket/node wizard and monitor certificate expiry dates ahead of renewal windows.
