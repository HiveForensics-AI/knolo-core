---
name: crowdsec-lapi-ha-and-bouncer-selection
description: Scale CrowdSec across fleets using a centralized PostgreSQL-backed LAPI, nftables/Traefik bouncers, and TLS-authenticated bouncer keys.
---
# Centralized LAPI & Bouncer Architecture

## Fleet Scaling
- In multi-node or Kubernetes environments, run a centralized CrowdSec **LAPI** backed by PostgreSQL (not SQLite) with TLS enabled, having log-parsing agents push alerts to LAPI while edge bouncers (`cs-firewall-bouncer` using nftables/ipset for L3/L4 drops, or Traefik/NGINX/Cloudflare bouncers for L7 CAPTCHA/403) pull decisions.
- Configure HTTP bouncers to **fail-open** (`fallback_remediation` / LAPI unreachable behavior) with local decision caching (`update_frequency: 10s`) so a brief LAPI restart never causes a site-wide 500 outage.
- Issue unique per-host bouncer API keys (`cscli bouncers add <host>`) and revoke keys cleanly on host decommission.
