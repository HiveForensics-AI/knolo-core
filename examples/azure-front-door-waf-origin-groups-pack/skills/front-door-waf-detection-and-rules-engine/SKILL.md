---
name: front-door-waf-detection-and-rules-engine
description: Harden Azure Front Door with Detection-mode WAF validation, scoped exclusions, and clean Rules Engine cache-key query filtering.
---
# WAF & Rules Engine Caching

## Edge Policies
- Stage new Azure Front Door WAF policies (`Microsoft_DefaultRuleSet_2.1` + `Microsoft_BotManagerRuleSet`) in **Detection** mode, analyze `FrontDoorWebApplicationFirewallLog` in Log Analytics, add narrow `MatchVariable` exclusions for false positives (e.g. JWT cookies or GraphQL JSON fields), then flip to **Prevention** mode.
- Use Front Door **Rules Engine** to strip tracking query parameters from cache keys (`UseQueryString: IgnoreSpecifiedQueryStrings`), enforce security headers (`HSTS`, `X-Content-Type-Options`), and enable Brotli/Gzip compression.
- Alert on `OriginHealthPercentage < 100` and `TotalLatency` / `5xx` spikes via Azure Monitor.
