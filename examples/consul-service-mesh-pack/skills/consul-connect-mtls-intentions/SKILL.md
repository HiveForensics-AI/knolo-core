# Consul Service Mesh Intentions & Health Check Tuning

## Operational Rules
- Enforce default-deny Connect service intentions so services can communicate over Envoy mTLS sidecars only when an explicit allow intention matches source and destination identities.
- Configure `deregister_critical_service_after` on ephemeral service checks so permanently dead containers are purged from DNS and catalog queries rather than lingering indefinitely.
- Use stale reads (`?stale`) on high-QPS service discovery DNS/HTTP lookups to spread read load across follower servers without bottlenecking the Raft leader.
- Monitor Connect leaf certificate expiry and intermediate CA rotation windows via `consul connect ca get-config`.

## Verification Checklist
- Test an unauthorized sidecar call and confirm Envoy rejects it based on default-deny intentions.
- Verify DNS discovery latency and `consul.catalog.service.query` metrics stay healthy under load.\n