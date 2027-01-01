# Cloudflare Pingora Rust Programmable Proxy, Zero-Downtime Upgrades, LB Failover & TLS Pack

Original Apache-2.0 engineering runbook covering Pingora ProxyHttp filters, active/passive upstream health checks, graceful FD-handoff upgrades, and Prometheus metrics.

## Included Skills
- `proxyhttp-lifecycle-and-connection-pooling` - ProxyHttp Filter Lifecycle & Upstream Connection Reuse
- `load-balancer-health-checks-and-retries` - LoadBalancer Active Health Checks & Idempotent Retries
- `graceful-fd-upgrade-and-metrics` - Zero-Downtime FD Handoff Upgrades & Prometheus Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1cd698c2ad7920b4071bb3292c6a8e59c1d0a6316e8b634945b984426746bab7`)
- Verified `stateRoot`: `sha256-4dc68b0e5b07c01ba6443c61905a8d7ee3b5ea4e38b7163900e13e3c53fa629d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudflare-pingora-rust-proxy-failover-pack/build.mjs
node examples/cloudflare-pingora-rust-proxy-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
