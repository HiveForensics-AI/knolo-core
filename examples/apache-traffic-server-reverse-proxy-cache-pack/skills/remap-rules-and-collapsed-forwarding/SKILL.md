---
name: remap-rules-and-collapsed-forwarding
description: Protect origin fleets from thundering herds during cache misses with ATS collapsed forwarding.
---
# remap.config Routing, Header Rewrite & Collapsed Forwarding

## Operational Guidance
- Enable collapsed_forwarding and background_fill_completed_threshold so concurrent misses on a hot URL coalesce into a single origin request.
- Use header_rewrite and regex_remap plugins to normalize cache keys, strip tracking query parameters, and enforce strict origin HSTS/Cache-Control policies.
