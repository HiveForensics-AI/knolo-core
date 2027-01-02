# CrowdSec Collaborative Threat Engine, AppSec Bouncers & False-Positive Whitelists Knowledge Pack

Collaborative intrusion prevention engineering for CrowdSec LAPI security engine, NGINX/Traefik/Firewall bouncers, explicit whitelist parsers, and AppSec virtual patching.

## Included Skills
- `crowdsec-whitelists-and-real-ip` - Mandatory Private/Office Whitelists, Real-IP Extraction & Avoiding Self-Lockout
- `crowdsec-lapi-ha-and-bouncer-selection` - Centralized LAPI with PostgreSQL, Firewall vs HTTP/Traefik Bouncers & Fail-Open Safety
- `crowdsec-appsec-waf-and-hub-updates` - CrowdSec AppSec Virtual Patching, Hub Scenario Updates & Metrics Monitoring

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 618c83204a16195a50a1d413b85222171fb0362c2798010e82a6fdfcc5b83c25`)
- Verified `stateRoot`: `sha256-f45583f4c7511bce9a33b203077fabfa3986414ab52ef6b97f6ba5bd978b5980`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/traefik-mesh-crowdsec-bouncer-pack/build.mjs
node examples/traefik-mesh-crowdsec-bouncer-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
