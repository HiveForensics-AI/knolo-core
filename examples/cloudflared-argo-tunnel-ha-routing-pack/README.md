# cloudflared Tunnel Multi-Replica HA, Ingress Rules & Origin mTLS Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering cloudflared multi-replica edge connections, QUIC/HTTP2 protocol fallback, catch-all ingress validation, and origin verification.

## Included Skills
- `multi-replica-ha-and-graceful-shutdown` - Multi-Replica cloudflared HA & Zero-Drop Pod Draining
- `ingress-ordering-and-origin-tls` - Strict Ingress Catch-Alls & Origin TLS Verification
- `protocol-fallback-and-prometheus-metrics` - QUIC Buffer Tuning, Protocol Fallback & Metrics Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 99c0b96b3d72e7cffe106b93315079bda721bc30dce730ccc2d86d48a2a1dd63`)
- Verified `stateRoot`: `sha256-7d2eedc49166322d4a95c84f1e472f9bdbc365d843dfe3c9fbda96bbd0b1b761`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudflared-argo-tunnel-ha-routing-pack/build.mjs
node examples/cloudflared-argo-tunnel-ha-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
