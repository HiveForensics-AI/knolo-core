---
name: multi-jvb-octo-and-colibri-metrics
description: Scale beyond a single JVB host cleanly and monitor packet loss and conference jitter.
---
# Horizontal Multi-JVB Scaling & Colibri Prometheus Metrics

## Operational Guidance
- Add additional JVB nodes pointing at the same Prosody/Jicofo control plane with Octo region labels enabled for geo-distributed conferences.
- Enable JVB Colibri REST/Prometheus exporter on loopback/private VLAN to alert on jitsi_jvb_bitrates, packet loss, and JVM GC pauses.
