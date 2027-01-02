# Azure Front Door Premium Private Link Origins, WAF Exclusions & Rules Engine Caching Knowledge Pack

Global Azure edge architecture for Azure Front Door Premium Private Link origins, WAF prevention-mode tuning, health-probe failover, and cache compression rules.

## Included Skills
- `front-door-private-link-and-origin-lock` - Premium Private Link Origins, X-Azure-FDID Header Checks & Zero Public Origin IPs
- `front-door-origin-groups-and-health-probes` - Multi-Region Origin Groups, HEAD Health Probes & Session Affinity Tradeoffs
- `front-door-waf-detection-and-rules-engine` - WAF Detection-to-Prevention Tuning, Narrow Exclusions & Rules Engine Cache Keys

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d8c70a6ad58d74729ffff8e60b91deba4e2b62a411ca7fb14e950cd9ad9aacb1`)
- Verified `stateRoot`: `sha256-1c3eab7e91407c195c97fd196feb911929ac715794d78abc5feef8120d00251d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-front-door-waf-origin-groups-pack/build.mjs
node examples/azure-front-door-waf-origin-groups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
