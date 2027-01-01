---
name: mpm-event-and-proxy-fcgi-decoupling
description: Eliminate bloated prefork mod_php processes and scale Apache 2.4 cleanly with event MPM.
---
# mpm_event Concurrency & PHP-FPM proxy_fcgi Decoupling

## Operational Guidance
- Switch from mpm_prefork + mod_php to mpm_event + mod_proxy_fcgi talking to PHP-FPM over Unix sockets so Apache handles thousands of idle keep-alive sockets with tiny RAM.
- Align ServerLimit, ThreadsPerChild, MaxRequestWorkers, and AsyncRequestWorkerFactor to host memory and verify httpd -M lists event_module.
