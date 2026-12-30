---
name: zkg-package-pinning-and-script-safety
description: Pin zkg Zeek packages (JA4, BZAR, spicy analyzers) and benchmark custom scripts before production reload.
---
# Pinned zkg Packages & Safe Custom Analyzer Rollouts

## Operational Guidance
- Install community Zeek packages (such as JA4 fingerprinting or Spicy protocol parsers) via zkg with pinned versions tested against replayed production PCAPs (zeek -C -r sample.pcap) before deploying to live sensors.
- Avoid unbounded global tables/sets without &create_expire / &read_expire timeouts inside custom Zeek scripts so long-running worker processes maintain flat memory usage over weeks.
