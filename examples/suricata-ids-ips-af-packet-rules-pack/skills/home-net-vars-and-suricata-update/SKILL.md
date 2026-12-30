---
name: home-net-vars-and-suricata-update
description: Define accurate HOME_NET/EXTERNAL_NET variables and manage rule sets reproducibly via suricata-update.
---
# Accurate Address-Group Scoping & Declarative suricata-update

## Operational Guidance
- Set HOME_NET, HTTP_SERVERS, and DNS_SERVERS accurately in suricata.yaml (never leaving overly broad defaults that mismatch cloud VPC CIDRs) so directional IDS/IPS signatures evaluate accurately without false positives.
- Manage Emerging Threats / custom signatures declaratively using suricata-update disable.conf, enable.conf, modify.conf, and drop.conf in Git, running suricata -T config validation before every live rule reload (USR2).
