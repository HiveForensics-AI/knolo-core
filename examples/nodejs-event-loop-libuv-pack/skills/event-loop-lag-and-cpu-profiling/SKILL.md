# Event Loop Lag Monitoring and Blocking Call Triage

In Node.js, a single synchronous 200ms operation freezes EVERY concurrent request, health check, and WebSocket heartbeat on that process for 200ms.

## Built-in low-overhead lag telemetry

- Instrument production services with `perf_hooks.monitorEventLoopDelay({ resolution: 20 })` and export p50/p99/max lag (in milliseconds) alongside `perf_hooks.performance.eventLoopUtilization()` (`ELU`); sustained `ELU > 0.8` or p99 lag `> 50ms` signals main-thread CPU saturation before HTTP timeouts spike.
- Never use `fs.*Sync`, `zlib.*Sync`, `crypto.pbkdf2Sync`, or `child_process.execSync` on hot request paths after startup.
- Watch out for catastrophic backtracking regexes (ReDoS) and multi-megabyte `JSON.parse` / `JSON.stringify` calls on untrusted request payloads — bound payload bytes strictly before parsing!
