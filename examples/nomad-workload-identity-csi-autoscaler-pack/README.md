# HashiCorp Nomad Workload Identity, CSI Volumes, Spread & Autoscaler Pack

Original Apache-2.0 engineering runbook covering Nomad Raft sizing, native Workload Identity JWTs for Vault/Consul, CSI storage plugins, and canary job deploys.

## Included Skills
- `workload-identity-and-canary-updates` - Native Workload Identity JWTs & Canary Update Stanzas
- `spread-topology-and-client-drain` - Multi-AZ Spread Stanzas & Graceful Node Drains

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b45a16690552af1ba70c6540ef2ca88514339c648c199dc8734f811fc46d1404`)
- Verified `stateRoot`: `sha256-d91962a8c643ee1268d35b74472b967c22ca38c6b419bfd8c5f5e15ac175374f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nomad-workload-identity-csi-autoscaler-pack/build.mjs
node examples/nomad-workload-identity-csi-autoscaler-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
