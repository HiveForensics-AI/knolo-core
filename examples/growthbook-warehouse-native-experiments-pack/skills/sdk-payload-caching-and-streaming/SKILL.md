---
name: sdk-payload-caching-and-streaming
description: Serve GrowthBook SDK feature payloads through CDN/GrowthBook Proxy with SSE streaming and client encryption.
---
# Zero-Downtime SDK Payload Caching & Encrypted Features

## Operational Guidance
- Front GrowthBook SDK endpoints with GrowthBook Proxy or a CDN cache (plus Redis/SSE streaming) so application servers never hit the GrowthBook MongoDB/API backend directly on every user request.
- Enable GrowthBook SDK payload encryption on browser/mobile endpoints whenever feature keys or targeting rules contain unreleased product names or internal enterprise tenant lists.
