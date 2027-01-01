---
name: fastcgi-and-reverse-proxy-tuning
description: Serve PHP/Python/CGI backends efficiently under tight memory constraints.
---
# FastCGI Process Pooling & mod_proxy Keepalive Tuning

## Operational Guidance
- Prefer Unix domain sockets for local FastCGI pools with bounded max-procs and check-local = disable when routing clean REST paths.
- Enable server.max-fds, server.max-connections, and server.max-keep-alive-idle calibrated to host RAM so slowloris clients cannot exhaust descriptors.
