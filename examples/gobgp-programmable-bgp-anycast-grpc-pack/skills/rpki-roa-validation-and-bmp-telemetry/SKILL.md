---
name: rpki-roa-validation-and-bmp-telemetry
description: Connect GoBGP to RPKI RTR validators (Routinator/StayRTR) and stream RIB state via BMP/Prometheus.
---
# RPKI Origin Validation & BGP Telemetry Observability

## Operational Guidance
- Connect edge GoBGP instances to redundant local RPKI RTR cache servers (Routinator or StayRTR) and drop RPKI-invalid routes automatically in import policies.
- Export GoBGP peer states, accepted prefix counts, and RIB flap counters via Prometheus or BMP monitors so dropped sessions or sudden prefix drops page network ops immediately.
