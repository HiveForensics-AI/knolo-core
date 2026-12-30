# Cilium ClusterMesh Multi-Cluster Pod Routing, Global Services & Shared Identity Policy Knowledge Pack

Original Apache-2.0 engineering runbook covering Cilium ClusterMesh non-overlapping pod CIDRs, service affinity failover, shared CA mTLS, and etcd/apiserver resilience.

## Included Skills
- `non-overlapping-cidrs-and-shared-ca` - ClusterMesh CIDR Planning, Unique IDs & Shared Root CA
- `global-services-and-local-affinity` - Global Services with Local Affinity & Automatic Failover
- `cross-cluster-network-policies-and-kvstore` - Cross-Cluster Identity Policies & Apiserver Sync Health

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e40b42be2ba394447b46ca702defd5fb8765be40e96e7f1716d649ebb06159d8`)
- Verified `stateRoot`: `sha256-918a2d998c3a0c7deb382f78aad54dbe16eb1ec2d6415fa869348f4d5d0f718e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cilium-clustermesh-multicluster-routing-pack/build.mjs
node examples/cilium-clustermesh-multicluster-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
