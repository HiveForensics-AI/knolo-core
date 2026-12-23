# Timeout, Body-Size, Buffer, and Rate-Limit Budgets

Default NGINX timeouts (60s across most phases) leave worker connections vulnerable to slow-header / slow-body resource exhaustion and upstream cascade hangs.

## Client-facing timeouts and payload caps

- Tighten ingress timeouts for public APIs: `client_header_timeout 10s;`, `client_body_timeout 15s;`, `send_timeout 15s;`, and `keepalive_timeout 30s;`.
- Cap payload and header sizes globally (`client_max_body_size 2m;`, `client_header_buffer_size 4k;`, `large_client_header_buffers 4 8k;`) and raise `client_max_body_size` strictly on dedicated upload locations.
- Enable `limit_req_zone` (keyed on `$binary_remote_addr` after `realip` resolution) and `limit_conn_zone` with explicit `limit_req_status 429;` and `limit_conn_status 429;` so abusive peers get deterministic backpressure instead of `503`.

## Upstream protection and buffering

- Set explicit `proxy_connect_timeout 3s;`, `proxy_send_timeout 15s;`, and `proxy_read_timeout 30s;` tailored per route (longer only on streaming/SSE endpoints where `proxy_buffering off;` is intentionally set).
- Keep `proxy_buffering on;` for normal APIs so slow mobile clients do not hold scarce backend app threads open while draining responses.
- Restrict `proxy_next_upstream` to idempotent failures (`error timeout`) and disable `non_idempotent` retries on `POST`/`PATCH` endpoints to prevent duplicate side effects.
