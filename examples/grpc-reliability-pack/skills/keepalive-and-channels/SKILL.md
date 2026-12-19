# gRPC Keepalive Tuning and Channel Lifecycle

## Hazard

Creating a new gRPC channel per request forces repeated TCP and TLS handshakes, triggers ephemeral port exhaustion under load, and discards HTTP/2 multiplexing. Conversely, long-lived channels configured with aggressive client keepalive pings trigger server-side `GOAWAY` frames with `ENHANCE_YOUR_CALM` (`too_many_pings`), abruptly severing healthy streams across an entire client process.

## Checklist

1. Reuse a single channel (or small fixed pool) per target authority across concurrent RPCs; shut channels down cleanly on process exit.
2. Align client `keepalive_time_ms` with the server's `keepalive_permit_without_calls` and `http2_min_recv_ping_interval_without_data_ms`; client ping intervals must stay strictly above the server minimum to prevent `ENHANCE_YOUR_CALM` disconnects.
3. Set `max_connection_age_ms` and `max_connection_age_grace_ms` on servers behind L4 load balancers so long-lived HTTP/2 connections periodically rebalance onto newly scaled pods.
4. Prefer L7 load balancing (client-side `round_robin` with DNS refresh, xDS, or an HTTP/2-aware proxy) instead of a single TCP L4 connection that pins all multiplexed streams to one backend replica.
5. Verify idle timeout settings (`client_idle_timeout_ms`) so infrequent callers tear down stale NAT mappings cleanly without leaking sockets.
