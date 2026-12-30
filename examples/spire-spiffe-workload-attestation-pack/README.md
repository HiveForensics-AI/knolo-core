# SPIRE & SPIFFE Workload Attestation, SVID Rotation & Federation Trust Bundles Knowledge Pack

Original Apache-2.0 engineering runbook covering SPIFFE IDs, SPIRE node and workload attestation selectors, short-lived X.509/JWT SVID rotation, and cross-cluster federation.

## Included Skills
- `node-and-workload-attestation-selectors` - SPIRE Node Attestation & Strict Workload Selector Binding
- `svid-ttl-and-zero-downtime-rotation` - Short-Lived X.509/JWT SVID Rotation & Grace Windows
- `trust-domain-federation-bundles` - Cross-Cluster SPIFFE Federation & Trust Bundle Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5ae37d2c0bd79bab27d155094450fd15dbfcafcfdb805549de5a332d6839fd8e`)
- Verified `stateRoot`: `sha256-9d6066a5d0d67dbc35136afbd85caa75b98cbfcc577e4ddd0c06df69344d806a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spire-spiffe-workload-attestation-pack/build.mjs
node examples/spire-spiffe-workload-attestation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
