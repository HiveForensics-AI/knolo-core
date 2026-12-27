---
name: apisix-plugins-ratelimit-and-lua-safety
description: Protect backends and OpenResty worker loops in Apache APISIX with Redis-backed limit-count, non-blocking cosockets, and low-cardinality Prometheus metrics.
---
# Plugin Safety & Observability

## Worker & Plugin Hygiene
- Use `limit-count` with `policy: redis` / `redis-cluster` (not `local`) for accurate multi-pod API quotas, and pair `openid-connect` / `jwt-auth` with `consumer-restriction` for tenant isolation.
- In custom Lua plugins, never call blocking `os.execute` or synchronous LuaSocket I/O inside NGINX worker phases—use OpenResty non-blocking `ngx.socket.tcp` (`resty.http`) and avoid global variable leaks.
- Export Prometheus metrics on a separate internal port (`9091`) and avoid enabling high-cardinality `extra_labels` on dynamic URI paths.
