# NGINX Gateway Fabric Kubernetes Gateway API, HTTPRoute Canary Splits & TLS Policy Knowledge Pack

Original Apache-2.0 engineering runbook covering NGINX Gateway Fabric GatewayClass/HTTPRoute design, ReferenceGrant cross-namespace security, and SnippetsFilter/Policy governance.

## Included Skills
- `gateway-httproute-and-referencegrant` - Role-Oriented Gateway API & Cross-Namespace ReferenceGrant Hygiene
- `weighted-canaries-and-header-routing` - Progressive Weighted Canaries & Deterministic Route Matching
- `policy-crds-and-zero-downtime-reloads` - Declarative NGINX Policy CRDs & Reload Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a9476a3a42a380064800f15736d1ff908bc17084c94d4edf538d1667a58fb985`)
- Verified `stateRoot`: `sha256-197e45b8e445950edab131baa72a1e6edb917667100e62fb756314574225019a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nginx-gateway-fabric-k8s-httproute-pack/build.mjs
node examples/nginx-gateway-fabric-k8s-httproute-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
