---
name: regex-testing-and-proxy-real-ip-hygiene
description: Test custom Fail2ban filters with fail2ban-regex and ensure ignoreip protects management VPNs and load balancers.
---
# Anchored fail2ban-regex Verification & Safe ignoreip Policies

## Operational Guidance
- Validate every custom filter regex against real log samples using fail2ban-regex /var/log/nginx/access.log /etc/fail2ban/filter.d/custom.conf, anchoring <HOST> cleanly to avoid ReDoS or log-injection false bans.
- Populate ignoreip with loopback, monitoring probes, and administrative WireGuard/Tailscale CIDRs, and never enable HTTP jails against a proxied app unless real client IPs are logged from trusted proxies only.
