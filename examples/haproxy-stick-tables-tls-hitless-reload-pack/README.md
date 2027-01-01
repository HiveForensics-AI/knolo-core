# HAProxy Hitless Socket Reloads, Stick-Table Rate Limiting & TLS 1.3 Pack

Original Apache-2.0 engineering runbook covering HAProxy expose-fd listeners, stick-table DDoS rate limiting, PROXY protocol v2, and runtime API drains.

## Included Skills
- `hitless-reloads-and-runtime-drain` - Hitless Listener FD Transfer & Graceful Backend Draining
- `stick-tables-and-proxy-protocol-v2` - Stick-Table Rate Limiting & PROXY Protocol v2 Preservation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2c3a20147af5b246c648731eaecad08d6272547d33931449614687f935a3ba07`)
- Verified `stateRoot`: `sha256-5659c5417da1bc3a46b56a623e193e2d90846d3a3ca95d819c97c950dd0d87cb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/haproxy-stick-tables-tls-hitless-reload-pack/build.mjs
node examples/haproxy-stick-tables-tls-hitless-reload-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
