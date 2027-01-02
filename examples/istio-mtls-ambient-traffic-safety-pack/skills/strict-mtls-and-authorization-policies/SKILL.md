# Istio PeerAuthenticationStrictMtls & Zero-Trust AuthorizationPolicy

## Enforcing Cryptographic Service Identity
- Deploy a mesh-wide `PeerAuthentication` with `mtls.mode: STRICT` (`PeerAuthenticationStrictMtls`) once all namespaces have sidecars or ambient ztunnel enabled so plaintext east-west traffic is refused at the proxy.
- Pair STRICT mTLS with a namespace default-deny `AuthorizationPolicy` (`spec: {}`) followed by explicit `ALLOW` policies matching verified SPIFFE `principals` (`cluster.local/ns/payments/sa/checkout`), HTTP methods, and normalized paths.
- Enable `pathNormalization: MERGE_SLASHES` and `DECODE_AND_MERGE_SLASHES` in `MeshConfig` so URL-encoded traversal tricks (`/admin/%2e%2e/public`) cannot bypass L7 path rules.\n