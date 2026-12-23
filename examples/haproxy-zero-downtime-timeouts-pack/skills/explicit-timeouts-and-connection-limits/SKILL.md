# HAProxy Timeout Hygiene & Connection Exhaustion Defense

## Mandatory Explicit Timeouts
Leaving any HAProxy timeout unset risks slowloris socket exhaustion or hung backend threads.
- Always declare explicit `timeout connect` (`3s`–`5s`), `timeout client` (`30s`–`60s`), `timeout server` (`30s`–`60s`), `timeout http-request` (`10s` to defeat slow-header attacks), `timeout http-keep-alive` (`5s`–`15s`), and `timeout queue` (`10s`–`30s`).
- Set `timeout tunnel` separately for WebSocket/gRPC streams rather than inflating `timeout client`/`timeout server` globally for all HTTP routes.
- Configure per-server `maxconn` below the backend app's worker thread/FD cap so HAProxy queues bursts cleanly instead of crashing origin servers.\n