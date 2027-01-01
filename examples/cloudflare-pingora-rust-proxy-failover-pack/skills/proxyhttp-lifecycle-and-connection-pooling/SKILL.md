---
name: proxyhttp-lifecycle-and-connection-pooling
description: Structure Pingora request_filter, upstream_peer, and response_filter hooks with safe connection pooling.
---
# ProxyHttp Filter Lifecycle & Upstream Connection Reuse

## Operational Guidance
- Reuse upstream TLS sessions and TCP pools by setting consistent HttpPeer sni, alpn, and pool_key options while bounding connect_timeout and read_timeout explicitly.
- Keep request_filter and upstream_request_filter strictly non-blocking so async Tokio worker threads never stall under slow backend or DNS lookups.
