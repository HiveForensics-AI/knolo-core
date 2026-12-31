---
name: cosocket-keepalive-and-blocking-call-avoidance
description: Keep OpenResty workers strictly non-blocking with cosocket pools and zero os.execute or blocking LuaSocket I/O.
---
# Non-Blocking Cosocket Keepalive Pools & Event-Loop Safety

## Operational Guidance
- Always use OpenResty cosocket libraries (lua-resty-redis, lua-resty-http) with explicit set_timeouts and set_keepalive(max_idle_ms, pool_size) instead of blocking C/LuaSocket calls that stall the entire NGINX worker.
- Avoid synchronous disk I/O or io.popen inside request phases; pre-load static certificates and regex tables in init_by_lua_block or refresh them asynchronously via ngx.timer.at.
