---
name: crowdsec-appsec-waf-and-hub-updates
description: Keep CrowdSec detection current with automated cscli hub upgrades, AppSec in-band virtual patching, and Prometheus alerting on active bans.
---
# AppSec Virtual Patching & Hub Maintenance

## Operations
- Enable CrowdSec **AppSec** (in-band WAF rulesets like `crowdsecurity/appsec-virtual-patching`) on Traefik/NGINX bouncers to block newly disclosed CVE exploit payloads (Log4Shell, Spring4Shell, PHP/WordPress RCEs) before upstream patches roll out.
- Schedule `cscli hub update && cscli hub upgrade` cleanly in maintenance automation and monitor CrowdSec's Prometheus `/metrics` (`cs_active_decisions`, `cs_lapi_route_requests_total`, `cs_parser_hits_ko`) for parser regressions.
- Audit `cscli decisions list` periodically and unblock mistaken users rapidly via `cscli decisions delete --ip <ip>`.
