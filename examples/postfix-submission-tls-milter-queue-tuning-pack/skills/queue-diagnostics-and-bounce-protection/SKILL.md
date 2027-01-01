---
name: queue-diagnostics-and-bounce-protection
description: Diagnose stuck queues with postqueue -j and throttle destination concurrency to protect IP reputation.
---
# Deferred Queue Triage & Outbound Rate Limiting

## Operational Guidance
- Inspect stuck deliveries using postqueue -j piped to jq and tune default_destination_rate_delay and maximal_queue_lifetime for major mailbox providers.
- Configure smtp_tls_security_level = dane (with local DNSSEC resolver) or may with smtp_tls_loglevel = 1 to verify outbound encryption coverage.
