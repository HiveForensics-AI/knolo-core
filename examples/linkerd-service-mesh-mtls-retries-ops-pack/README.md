# CNCF Linkerd Service Mesh Identity Rotation, ServiceProfiles & Tap Pack

Original Apache-2.0 engineering runbook covering Linkerd trust-anchor issuer rotation via cert-manager, retry budgets, native sidecar containers, and proxy resource sizing.

## Included Skills
- `identity-issuer-cert-manager-rotation` - Automated Trust-Anchor & Identity Issuer Rotation
- `retry-budgets-and-native-sidecars` - Retry Budgets, Timeouts & Kubernetes Native Sidecars

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3e35b8af6c30ea4869a99f890fb74cea965fb18a709310c842ae7fb0777f5cac`)
- Verified `stateRoot`: `sha256-53382e5a3b4af7d0c35af4cc1f1e96bbe171914d7787e54a96b457f9e09243fa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linkerd-service-mesh-mtls-retries-ops-pack/build.mjs
node examples/linkerd-service-mesh-mtls-retries-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
