# CoreDNS & NodeLocal DNSCache Kubernetes Resolution, Loop Detection & Tuning Pack

Original Apache-2.0 engineering runbook covering CoreDNS cache prefetch, NodeLocal DNSCache conntrack bypass, ndots:5 mitigation, and loop plugin safety.

## Included Skills
- `nodelocal-dnscache-and-ndots-tuning` - NodeLocal DNSCache Conntrack Bypass & ndots Latency Fix
- `coredns-cache-prefetch-and-ready-probes` - CoreDNS Negative Caching, Prefetch & Horizontal Autoscaling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e460caed2fbc23510f1398ac59713f3349ecab86336cdbc277f287efa07c3faa`)
- Verified `stateRoot`: `sha256-40a6c37e9a7753aa1791bda767542e7679f6c91544dffcdfe5f9bb85179e17a5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/coredns-kubernetes-autopath-nodelocal-cache-pack/build.mjs
node examples/coredns-kubernetes-autopath-nodelocal-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
