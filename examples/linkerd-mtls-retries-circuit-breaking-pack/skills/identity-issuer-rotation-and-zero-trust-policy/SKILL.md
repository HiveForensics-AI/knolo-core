# Linkerd Trust Anchor Rotation & Default-Deny Authorization

## Maintaining Continuous mTLS Identity
Linkerd's Rust micro-proxy (`linkerd2-proxy`) enforces automatic mTLS between meshed pods using 24-hour leaf certificates signed by an identity issuer intermediate.
- Automate identity issuer certificate rotation via `cert-manager` (`duration: 48h`, `renewBefore: 24h`) backed by an external Trust Anchor, and always append the incoming root to `trust-manager` / `identityTrustAnchorsPEM` at least 24 hours before switching issuers so existing leaf certs verify seamlessly.
- Set `defaultInboundPolicy: all-authenticated` (or `deny` for sensitive namespaces) and declare explicit `Server` + `AuthorizationPolicy` + `MeshTLSAuthentication` CRDs targeting specific ServiceAccounts rather than broad CIDR ranges.
- Keep the `linkerd-identity` and `linkerd-destination` control-plane components in HA mode (3 replicas, anti-affinity, PDB) so proxy startup never stalls during node drains.\n