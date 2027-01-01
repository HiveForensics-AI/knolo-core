---
name: fs-cli-diagnostics-and-rtp-port-hygiene
description: Keep audio quality crisp and troubleshoot one-way audio or jitter quickly.
---
# fs_cli Live Diagnostics, RTP Port Ranges & Core Dumps

## Operational Guidance
- Pin rtp-start-port and rtp-end-port in switch.conf.xml to match firewall UDP rules and verify ext-rtp-ip/ext-sip-ip behind NAT.
- Monitor show channels count, sofia status, and sofia status profile via fs_cli -x in Prometheus exporters.
