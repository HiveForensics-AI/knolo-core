# Shopify Toxiproxy Deterministic Network Fault Injection, Latency Toxics & Timeout Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering Toxiproxy deterministic proxy topologies, latency/bandwidth/timeout toxics, and CI resilience test assertions.

## Included Skills
- `proxy-topology-and-client-timeouts` - Deterministic Proxy Topologies & Client Timeout Verification
- `latency-jitter-and-reset-peer-toxics` - Latency Jitter, Partial Packet Slicing & Retry-Storm Tests
- `ci-cleanup-and-production-isolation` - Deterministic Test Teardown & Strict Environment Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2e9cd2935b002775d6c593c83e27627fe2d562eb56e2b01c0cd27e336997f882`)
- Verified `stateRoot`: `sha256-b6586d78eb6b4acd00117e0cf0e9d4d2ba122945bedf114e287fdd829b31de04`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/toxiproxy-fault-injection-resilience-pack/build.mjs
node examples/toxiproxy-fault-injection-resilience-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
