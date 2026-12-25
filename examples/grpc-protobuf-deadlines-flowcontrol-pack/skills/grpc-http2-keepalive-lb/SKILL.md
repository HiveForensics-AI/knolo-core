---
name: grpc-http2-keepalive-lb
description: Avoiding L4 sticky-connection skew on HTTP/2, aligning keepalive_time with server enforcement policies, and bounding max message size.
---

# gRPC HTTP/2 Keepalive, Client-Side Load Balancing & Message Size Caps

## HTTP/2 Connection Hygiene
- Because HTTP/2 multiplexes all RPCs onto one TCP connection, a plain L4 TCP load balancer pins traffic to a single backend pod; use L7 Envoy/xDS or headless-service client-side round-robin with `max_connection_age` + jitter.
- Align client `keepalive_time_ms` above server `min_ping_interval_without_data` to prevent `ENHANCE_YOUR_CALM` (`GOAWAY`) disconnects, and set explicit `max_receive_message_length` caps.
