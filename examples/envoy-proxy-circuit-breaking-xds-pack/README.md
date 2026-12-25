# Envoy Proxy Circuit Breaking, Outlier Detection & xDS Safety Knowledge Pack

Apache-2.0 production reference pack for Envoy cluster circuit breakers, outlier detection, retry budgets, and xDS config safety.

## Included Skills
- `envoy-circuit-breakers-retries` - Envoy Cluster Circuit Breakers & Retry Budgets
- `envoy-outlier-detection-lb` - Envoy OutlierDetection, Panic Thresholds & Load Balancing
- `envoy-xds-tls-overload` - Envoy xDS NACK Safety, Overload Manager & TLS Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 06daa8862e1dac361268232a2bbe2f69df45a648df3da0ef69444634342014fa`)
- Verified `stateRoot`: `sha256-2be71390a90fc1487bfa8c913c3ac260d63c55c884c50e73643eca3074e9e6cb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/envoy-proxy-circuit-breaking-xds-pack/build.mjs
node examples/envoy-proxy-circuit-breaking-xds-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
