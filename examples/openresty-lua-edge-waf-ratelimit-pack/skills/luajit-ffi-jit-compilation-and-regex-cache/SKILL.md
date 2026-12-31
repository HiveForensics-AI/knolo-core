---
name: luajit-ffi-jit-compilation-and-regex-cache
description: Enable PCRE JIT compilation with the jo flag and avoid NYI LuaJIT aborts in hot request paths.
---
# LuaJIT Hot-Path Optimization & PCRE Regex Caching

## Operational Guidance
- Pass the 'jo' flags (JIT + compiled regex cache) to ngx.re.match/ngx.re.gsub and size lua_regex_cache_max_entries so dynamic patterns do not trigger constant PCRE recompilation.
- Pre-allocate Lua tables with table.new, avoid string concatenation inside tight loops, and profile hot workers with systemtap/flamegraphs to eliminate JIT trace aborts.
