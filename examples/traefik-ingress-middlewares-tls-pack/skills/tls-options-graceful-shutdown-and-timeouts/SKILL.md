# TLS 1.2/1.3 Hardening, Transport Timeouts & Graceful Drains

## Zero-Error Rolling Restarts
- Configure a default `TLSOption` with `minVersion: VersionTLS12`, strong AEAD cipher suites (ECDHE + AES-GCM / ChaCha20-Poly1305), and `sniStrict: true` so unmatched hostnames never fall back to Traefik's self-signed default certificate.
- Tune `entryPoints.<websecure>.transport.respondingTimeouts` (`readTimeout`, `idleTimeout`) and `lifeCycle.requestAcceptGraceTimeout` + `graceTimeOut` aligned with Kubernetes `terminationGracePeriodSeconds` so in-flight HTTP/2 and WebSocket streams drain cleanly during deployments.
- Enable `ServersTransport` with explicit `forwardingTimeouts.dialTimeout` and `responseHeaderTimeout` so a stalled backend pod cannot pin edge worker goroutines indefinitely.\n