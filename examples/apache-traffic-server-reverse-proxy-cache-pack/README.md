# Apache Traffic Server (ATS) Reverse Proxy, Raw Disk Cache, remap.config & TLS Session Pack

Original Apache-2.0 engineering runbook covering Apache Traffic Server storage.config raw partitions, remap/header_rewrite rules, collapsed forwarding, and traffic_ctl telemetry.

## Included Skills
- `raw-disk-cache-and-ram-cache-sizing` - Raw Partition Cache, Volume Striping & RAM Cache Tuning
- `remap-rules-and-collapsed-forwarding` - remap.config Routing, Header Rewrite & Collapsed Forwarding
- `tls-sni-and-traffic-ctl-observability` - sni.yaml TLS Controls & traffic_ctl Live Diagnostics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: faade1faf999014b08e6f3c235928d96ccab5fea93d76a7b22d07ecdc443ab69`)
- Verified `stateRoot`: `sha256-7161d04619fa0c3b95e6beb630b9e5426a122e464402273abc7e73c4505c4b31`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-traffic-server-reverse-proxy-cache-pack/build.mjs
node examples/apache-traffic-server-reverse-proxy-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
