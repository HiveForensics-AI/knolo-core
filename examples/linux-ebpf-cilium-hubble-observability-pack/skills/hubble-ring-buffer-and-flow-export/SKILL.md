---
name: hubble-ring-buffer-and-flow-export
description: Size Hubble ring buffers, filter noisy flows, and pinpoint policy-drop reasons in Kubernetes.
---
# Hubble Ring-Buffer Sizing, Flow Filtering & Drop Diagnostics

## Reliable Flow Visibility
- Size `hubble-event-buffer-capacity` as a power of two (e.g. 4095 or 16383) and monitor `hubble_lost_events_total` to ensure bursty packet drops do not overwrite forensic ring history.
- Filter exported Hubble flows to `DROPPED`, `ERROR`, and sampled L7 verdict events so log pipelines are not flooded by benign `FORWARDED` health-check traffic.
