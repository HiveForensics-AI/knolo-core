# HashiCorp Vault Agent Sidecar Templates, Lease Renewal & Atomic Secret Reloads Knowledge Pack

Kubernetes secret-delivery patterns for Vault Agent Injector sidecars, atomic template rendering, short-lived dynamic DB lease renewal, and memory-backed tmpfs mounts.

## Included Skills
- `vault-agent-tmpfs-and-init-vs-sidecar` - Memory-Backed tmpfs Secret Volumes, Init-Only vs Sidecar Lease Renewal & Auth Method
- `vault-agent-templates-and-graceful-reload` - Atomic Consul-Template Rendering, SIGHUP/Reload Commands & Dynamic DB Rotation
- `vault-agent-caching-and-failure-modes` - Vault Agent Local Caching, Exit-On-Retry-Failure & Sidecar Resource Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a0bc9256761536a19ae7d29e77bb768769ad90f0ff82121ddd4e72ecc64160ad`)
- Verified `stateRoot`: `sha256-4b585a6b2be8af3782e12a0e160110a5de0d575137c878ccfcccda7ea348a077`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vault-agent-injector-sidecar-templates-pack/build.mjs
node examples/vault-agent-injector-sidecar-templates-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
