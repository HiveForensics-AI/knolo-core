# Caddy Reverse Proxy Upstream Health & Failover

## Operational Rules
- Combine active `health_uri` probes with passive `fail_duration` and `max_fails` so dead backends are evicted within seconds while avoiding thundering-herd retries.
- Set explicit `transport http` timeouts (`dial_timeout`, `response_header_timeout`, `read_timeout`) tailored to upstream SLOs rather than relying on unbounded defaults.
- Preserve trusted client IP headers only from known edge CIDRs via `trusted_proxies` so untrusted clients cannot spoof `X-Forwarded-For`.
- Configure `lb_try_duration` and `lb_try_interval` conservatively for idempotent GET requests and disable automatic retries for non-idempotent POST mutations.

## Verification Checklist
- Test backend shutdown and verify zero 502 spikes during active failover in integration smoke checks.
- Audit access logs to confirm `X-Forwarded-For` strips spoofed headers from untrusted source IPs.\n