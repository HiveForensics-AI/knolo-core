---
name: extauthz-authservice-and-ratelimitservice
description: Configure Emissary AuthService with failure_mode_allow=false and RateLimitService domain labels.
---
# Fail-Closed AuthService ExtAuthz & Edge Rate Limiting

## Operational Guidance
- Set failure_mode_allow: false on production Emissary AuthService CRDs using gRPC (proto: grpc) with tight timeout_ms and dedicated HPA replicas so an auth service outage fails closed rather than bypassing authentication.
- Attach structured RateLimitService labels on sensitive login/checkout Mappings backed by Redis so burst abuse is throttled cleanly at Envoy before hitting application pods.
