# CNCF CoreDNS Kubernetes Plugin Pipeline, Cache Tuning, Loop Detection & Forward Failover Pack

Original Apache-2.0 engineering runbook covering CoreDNS Corefile ordering, ndots/autopath mitigation, NodeLocal DNSCache, and Prometheus latency SLIs.

## Included Skills
- `corefile-cache-loop-and-forward-tuning` - Corefile Cache, Loop Guard & Forward Policies
- `nodelocal-dnscache-and-conntrack-relief` - NodeLocal DNSCache & Conntrack Table Relief
- `coredns-prometheus-slis-and-reload-safety` - CoreDNS Metrics SLIs & Safe Config Reloads

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8fa39ec390d386cdb4b689986fc9e4968655764efed8fcbe68d26a0807b18b76`)
- Verified `stateRoot`: `sha256-98e64d59aa5abb5c6face035847e2abe8f5d2c41409556f018183697b5e2ba7b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/coredns-kubernetes-cache-autopath-forward-pack/build.mjs
node examples/coredns-kubernetes-cache-autopath-forward-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
