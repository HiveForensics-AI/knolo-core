# HashiCorp Nomad Task Drivers, Spread Constraints & Rolling Update Health Checks Knowledge Pack

Orchestration runbooks for HashiCorp Nomad Raft server quorums, service/batch job update stanzas, memory oversubscription bounds, and Workload Identity.

## Included Skills
- `nomad-update-stanza-and-auto-revert` - Rolling Canary Updates, Health Checks & Automatic Revert Safety
- `nomad-spread-constraints-and-resources` - Failure-Domain Spread, Distinct-Hosts Constraints & Memory Oversubscription
- `nomad-acl-workload-identity-and-raft` - Nomad ACLs, OIDC Workload Identities & Server Raft Quorum Health

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: aae74d5b31dabe7905c5f8ef495e65a9434b9d17c6ed8f85ad5b8e6a8632fbf1`)
- Verified `stateRoot`: `sha256-a6bc8dfacb2fef5fcdd7d7e803661300006a41622530dfcdc3ef3a48e5520395`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nomad-hashicorp-scheduling-pack/build.mjs
node examples/nomad-hashicorp-scheduling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
