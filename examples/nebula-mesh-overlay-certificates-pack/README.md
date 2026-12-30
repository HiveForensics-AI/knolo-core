# Slack Nebula Overlay Mesh, Lighthouse Routing & Mutual Certificate Firewall Knowledge Pack

Original Apache-2.0 engineering runbook covering Nebula CA certificate scoping, redundant Lighthouse topologies, unsafe_routes subnet bridging, and group-based firewall rules.

## Included Skills
- nebula-ca-signing-and-group-scoping - Nebula Offline CA Rotation & Scoped Host Certificates
- redundant-lighthouses-and-nat-punching - Multi-Region Lighthouse Redundancy & NAT Traversal
- nebula-group-firewall-and-unsafe-routes - Default-Deny Group Firewalls & Subnet Gateway Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 35db364d3932d92c0adc67da7256c78bc31705e374a235fed8f3ea1a12963527)
- Verified stateRoot: sha256-0853deadecf5b7d86d87a7751bea57e42ea1d170b8f1072301c99c112a5571ea
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/nebula-mesh-overlay-certificates-pack/build.mjs
node examples/nebula-mesh-overlay-certificates-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
