---
name: per-unit-ratelimits-and-namespace-isolation
description: Stop noisy container or database crashes from silently dropping critical kernel/auth logs.
---
# Per-Service LogRateLimit & Journal Namespaces

## Operational Guidance
- Configure LogRateLimitIntervalSec and LogRateLimitBurst per noisy systemd unit (or isolate high-volume daemons into a dedicated LogNamespace=) instead of disabling global rate limits.
- Keep ForwardToSyslog=no when Fluent Bit/Vector reads the binary journal directly via cursor files to avoid duplicate serialization overhead.
