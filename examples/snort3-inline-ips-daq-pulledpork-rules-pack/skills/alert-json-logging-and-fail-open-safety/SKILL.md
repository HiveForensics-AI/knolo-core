---
name: alert-json-logging-and-fail-open-safety
description: Stream JSON detections to SIEM collectors and prevent inline IPS crashes from blackholing traffic.
---
# Structured alert_json Output & Inline Fail-Open Safety

## Operational Guidance
- Configure alert_json with explicit timestamp, pkt_num, proto, src_ap, dst_ap, sid, and action fields for clean Fluent Bit or Vector ingestion.
- Use hardware bypass NICs or watchdog-monitored DAQ fail-open policies on inline WAN links so a Snort restart does not sever production connectivity.
