---
name: crowdsec-whitelists-and-real-ip
description: Prevent CrowdSec bouncers from banning your own load balancers, health checks, or office NAT IPs by configuring whitelists and real client IP parsing first.
---
# CrowdSec Whitelists & Real-IP Safety

## Anti-Lockout Invariants
- Before attaching any blocking bouncer in `crowdsec`, verify `crowdsecurity/whitelists` (private RFC1918 subnets) plus a custom `s02-enrich` whitelist covering your office/VPN NAT IPs, monitoring probes, and upstream CDN/LB IPs so a misconfigured probe can never lock out admins or ban your own reverse proxy.
- Confirm NGINX/Traefik logs record the **true client IP** (via `real_ip_header` / `forwardedHeaders.trustedIPs` restricted to trusted CDN CIDRs) before CrowdSec parses access logs—otherwise CrowdSec bans the load balancer IP and takes the whole site offline.
- Start new scenarios or AppSec collections in **simulation mode** (`simulation.yaml`) for 48–72 hours to review `cscli alerts list` for false positives before enforcing bans.
