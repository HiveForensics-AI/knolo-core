---
name: cloud-armor-rate-limiting-and-adaptive
description: Defend GCP services against L7 floods and credential stuffing with Cloud Armor Adaptive Protection, rate_based_ban rules, and custom header/IP keys.
---
# L7 DDoS & Rate-Limiting Controls

## Rate & Bot Defense
- Use `rate_based_ban` (temporary ban window, e.g. `banDurationSec: 300`, returning HTTP `429`) on abusive login/scraping endpoints and `throttle` on normal API burst shaping.
- Pick `enforceOnKey` carefully (`ALL_IPS` / `IP` / `XFF_IP` / `HTTP_HEADER` such as `X-Api-Key` / `TLS_JA4_FINGERPRINT`) so corporate NAT gateways are not collateral damage.
- Enable **Cloud Armor Adaptive Protection** (Enterprise tier) to automatically detect anomalous L7 traffic spikes and surface suggested CEL mitigation rules in Cloud Monitoring.
