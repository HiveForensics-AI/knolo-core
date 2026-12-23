# Request Smuggling, Off-by-Slash, and Path Normalization Defense

Parser disagreements between NGINX and backend servers cause request smuggling, cache poisoning, and path-traversal authorization bypasses.

## Upstream framing and keepalive safety

- Always set `proxy_http_version 1.1;` and `proxy_set_header Connection "";` for standard HTTP upstreams (or map `Upgrade` explicitly only on WebSocket locations) so hop-by-hop `Connection` smuggling cannot strip security headers or desynchronize keepalive pools.
- Keep `underscores_in_headers off;` (the default) and `ignore_invalid_headers on;` so malformed header names cannot bypass WAF rules while being normalized by a backend WSGI/CGI gateway.
- Never allow untrusted clients to control `X-Accel-Redirect` destinations or upstream host variables without strict regex validation and an internal-only allowlist.

## Path normalization and alias traps

- Watch the off-by-slash `alias` trap: `location /static { alias /var/www/static/; }` allows `/static../secrets.env` to escape `/var/www/static/`. Always match trailing slashes on both `location /static/` and `alias /var/www/static/;`.
- Remember that `proxy_pass http://backend;` (without a URI path) forwards the raw un-normalized client URI, whereas `proxy_pass http://backend/;` (with a trailing slash or URI) normalizes the URI first — mismatching this with `location` auth rules can bypass prefix ACLs via `/..;/` or `%2e%2e`.
- Keep `merge_slashes on;` (default) and verify backend frameworks agree on semicolon path parameters (`/admin;x`) and encoded slashes (`%2f`).
