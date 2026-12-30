---
name: realistic-target-feeds-and-keepalive
description: Feed parameterized HTTP targets via JSON/HTTP format with controlled keepalive and timeout settings.
---
# Realistic Target Mixes, Keepalive & Timeout Controls

## Operational Guidance
- Supply weighted multi-endpoint target lists (-format=json) with realistic payload sizes, auth headers, and distinct entity IDs rather than hammering one cached GET endpoint repeatedly.
- Set explicit -timeout (matching production client SLOs) and test both -keepalive=true (internal mesh) and -keepalive=false (cold public TLS clients) when validating ingress capacity.
