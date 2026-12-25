---
name: arrow-flight-streaming-and-auth
description: Scale Arrow Flight RPC reads across partitioned endpoints with bearer auth and bounded record batches.
---
# Arrow Flight Ticket Routing, Bearer Auth & Parallel Endpoints

## High-Throughput Flight RPC
- Return partitioned `FlightEndpoint` tickets from `GetFlightInfo` so clients can pull record batches in parallel across stateless worker pods without funneling through a single coordinator.
- Enforce per-batch target sizes (e.g. 64K-256K rows or 4-16 MiB uncompressed) to balance gRPC frame overhead against receiver peak memory and avoid 64 MiB default message limits.
- Authenticate handshakes via `Bearer` token middleware over TLS and bind short-lived opaque tickets with HMAC signatures to prevent ticket tampering or cross-tenant data reads.
