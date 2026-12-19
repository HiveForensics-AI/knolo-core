---
name: mtls-zero-downtime-rotation
description: Rotate leaf certificates and intermediate CAs for mTLS services without dropping active traffic.
---

# Zero-Downtime mTLS Certificate and CA Rotation

## Core Rule

Never swap trust stores and leaf certificates in a single step. Separate trust distribution, leaf cutover, and old-CA retirement into three distinct phases with an explicit overlap window.

## Four-Phase Rollout

1. **Distribute dual trust bundle**: append the new root or intermediate CA to every client and server trust bundle while keeping the current CA active. Verify reload on all nodes before issuing any leaf from the new CA.
2. **Issue and deploy new leaf certificates**: roll servers and clients onto leaf certificates chained to the new CA. During this window, peers validate both old and new chains seamlessly.
3. **Verify zero residual handshakes on the old CA**: inspect TLS handshake metrics or connection logs by issuer Subject Key Identifier (SKI) until 100% of active peers present certificates from the new CA across at least one full connection-pool TTL.
4. **Retire the old CA**: remove the deprecated CA from trust bundles and reload.

## Operational Guardrails

- **Overlap window**: keep both CAs trusted for at least `2 * max_connection_lifetime + deployment_window` (typically 24-72 hours for internal services).
- **Atomic file swap**: write new certificate chains to a temp file on the same filesystem and atomically `rename` before signaling reload (`SIGHUP` or hot-reload hook) so readers never observe a half-written chain.
- **No process restart required**: prefer `tls.SecureContext` refresh (Node.js) or SDS/file-watch reload (Envoy/Nginx) over full restarts to avoid cold-cache storms.
