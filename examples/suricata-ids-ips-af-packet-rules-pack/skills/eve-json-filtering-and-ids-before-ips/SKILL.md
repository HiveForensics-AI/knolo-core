---
name: eve-json-filtering-and-ids-before-ips
description: Run Suricata in IDS mode before inline IPS drops and filter eve.json outputs to avoid disk saturation.
---
# IDS-Before-IPS Validation & Lean eve.json SIEM Pipelines

## Operational Guidance
- Validate inline IPS drop rules in passive IDS / alert mode across representative traffic first and use fail-open bypass hardware or NFQUEUE --queue-bypass where uptime outweighs inline blocking.
- Enable only needed eve.json event types (alert, dns, tls, http, flow, anomaly) with logrotate or direct Vector/Filebeat streaming so verbose packet/payload logging does not fill sensor NVMe disks.
