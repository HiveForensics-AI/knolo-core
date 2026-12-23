# Forwarded Header and Real-IP Trust Boundaries

Upstream applications routinely trust `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Real-IP`, or `Host` for rate limiting, IP allowlists, redirect URLs, and auth decisions. If NGINX passes client-supplied values through untouched, callers can spoof their IP or scheme trivially.

## Overwriting untrusted ingress headers

- At the edge proxy (directly facing the public Internet), NEVER use `$proxy_add_x_forwarded_for` without stripping or replacing client-supplied `X-Forwarded-For` unless your upstream parses right-to-left with a known hop count; safer edge practice is `proxy_set_header X-Real-IP $remote_addr;` and `proxy_set_header X-Forwarded-For $remote_addr;` (or using `ngx_http_realip_module` with strict `set_real_ip_from <trusted_cdn_cidr>;` and `real_ip_recursive on;`).
- Always overwrite `X-Forwarded-Proto $scheme;` and `X-Forwarded-Host $host;` (or a fixed canonical server name) rather than forwarding client-supplied headers.
- Clear internal authentication headers explicitly (`proxy_set_header X-Internal-User "";`) before conditionally setting them from an `auth_request` subrequest.

## Host header and default server lock-down

- Define an explicit `default_server` block for ports 80 and 443 that returns `444` (close connection without response) so unmatched `Host` headers and direct IP scans never route to your first virtual host.
- Use `$host` (normalized, lowercase, validated) or an explicit literal domain rather than `$http_host` when constructing redirects or cache keys.
