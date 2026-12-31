# BunkerWeb NGINX/ModSecurity CRS WAF, Automated ACME TLS, Bad-Behavior Banning & Kubernetes Ingress Pack

Original Apache-2.0 engineering runbook covering BunkerWeb OWASP CRS anomaly scoring, reverse-proxy real-IP trust, CrowdSec/DNSBL plugins, and false-positive exclusion rules.

## Included Skills
- `owasp-crs-paranoia-and-exclusions` - OWASP CRS Anomaly Thresholds & Surgical False-Positive Exclusions
- `real-ip-trust-and-bad-behavior-thresholds` - Trusted Upstream Proxy CIDRs & Bad-Behavior Banning
- `scheduler-config-sync-and-ha-redis-state` - Multi-Node BunkerWeb Scheduler, Shared DB & Redis Ban Sync

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 95870de26ddbf49619ebb863b5b4f8fbc82f5990b49cc8acfc297b512b205b80`)
- Verified `stateRoot`: `sha256-b1878c915315db983777297b5ccdf0c228e583215d7f28220f50601932c5f5bb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bunkerweb-nginx-modsecurity-waf-automation-pack/build.mjs
node examples/bunkerweb-nginx-modsecurity-waf-automation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
