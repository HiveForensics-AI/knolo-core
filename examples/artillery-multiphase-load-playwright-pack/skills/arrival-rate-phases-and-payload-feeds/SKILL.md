---
name: arrival-rate-phases-and-payload-feeds
description: Model warm-up, ramp-up, and sustained soak phases in Artillery with realistic parameterized CSV payloads.
---
# Multi-Phase Arrival Rates & Parameterized Payload Feeds

## Operational Guidance
- Structure Artillery YAML phases sequentially (warm-up -> rampTo -> sustained steady-state -> spike) using arrivalRate rather than fixed virtual users so the test maintains realistic request arrival pressure.
- Feed randomized non-repeating test accounts and entity IDs via payload CSV files (order: random) and cleanup fixtures after runs so database caches and rate limiters see production-like cardinality.
