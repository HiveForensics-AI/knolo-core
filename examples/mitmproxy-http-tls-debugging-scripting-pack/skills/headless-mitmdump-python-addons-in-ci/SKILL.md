---
name: headless-mitmdump-python-addons-in-ci
description: Automate fault injection, header assertions, and latency simulation with mitmdump -s Python addons.
---
# Headless mitmdump Python Addons for Contract & Chaos Testing

## Operational Guidance
- Write lightweight Python addon classes implementing request(flow) and response(flow) hooks run via mitmdump -s addon.py to inject HTTP 429/503 retries, verify Idempotency-Key headers, or assert zero leaked secrets in outbound traffic.
- Record deterministic .mitm flow captures and replay server responses offline with mitmdump -S capture.mitm during integration tests to eliminate flaky third-party sandbox dependencies.
