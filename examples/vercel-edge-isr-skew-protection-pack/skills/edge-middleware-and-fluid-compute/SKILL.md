---
name: edge-middleware-and-fluid-compute
description: Keep Edge Middleware lightweight for routing and enforce real authorization checks inside server route handlers.
---
# Edge Middleware Auth Boundaries & Fluid Compute Connection Reuse

## Runtime & Auth Separation
- Use Edge Middleware only for fast redirects, geolocation, and coarse session-cookie presence checks; always verify cryptographic JWT/session permissions at the Data Access Layer so middleware matcher bypasses cannot expose data.
- Reuse HTTP/database pools at module scope under Fluid Compute and attach `waitUntil()` for background telemetry rather than awaiting non-critical writes inline.
