---
name: aws-waf-rate-based-and-bot-control
description: Stop credential stuffing and API scraping in AWS WAF using path-scoped Rate-Based Rules, X-Forwarded-For awareness, and Challenge actions.
---
# Rate Limiting & Bot Mitigation

## Traffic Protection
- Create tight **Scope-Down** Rate-Based Rules specifically for high-value endpoints (`/api/login`, `/api/otp`, `/api/checkout`, `/search`) with much lower thresholds (e.g. `100` req / 5 min) than your global site-wide DDoS rate limit.
- Configure `AggregateKeyType` deliberately: use `FORWARDED_IP` (`fallbackBehavior: MATCH`) when behind a trusted CDN/proxy, or custom `HTTP_HEADER` / `CUSTOM_KEYS` (e.g. `IP + URI` or API key) to avoid penalizing corporate NAT users.
- Prefer `Challenge` (silent JS proof-of-work) or `CAPTCHA` over hard `Block` on browser-facing scraping rules to protect legitimate edge cases.
