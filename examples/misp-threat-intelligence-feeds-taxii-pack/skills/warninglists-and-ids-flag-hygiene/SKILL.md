---
name: warninglists-and-ids-flag-hygiene
description: Enable MISP Warninglists and enforce to_ids + decay scoring so CDN/DNS IPs never trigger SIEM block outages.
---
# MISP Warninglists & Decay Scoring Against False-Positive Blocks

## Operational Guidance
- Enable and regularly update all relevant MISP Warninglists (Cloudflare, AWS, Google DNS, RFC1918, Microsoft 365) and filter downstream SIEM/Suricata exports with enforceWarninglist=true so noisy third-party feeds never block legitimate infrastructure.
- Export indicators to blocking controls strictly with to_ids=true, high confidence tags, and MISP Object/Attribute decay models so stale 6-month-old dynamic IPs age out automatically.
