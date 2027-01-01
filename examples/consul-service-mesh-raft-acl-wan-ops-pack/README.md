# HashiCorp Consul Raft Autopilot, Default-Deny ACLs & Intention Mesh Pack

Original Apache-2.0 engineering runbook covering Consul server Raft autopilot, default-deny ACL tokens, service intentions, and snapshot agent backups.

## Included Skills
- `raft-autopilot-and-acl-default-deny` - Raft Autopilot Health & Default-Deny ACL Bootstrapping
- `intentions-and-snapshot-agent` - Zero-Trust Service Intentions & Automated Raft Snapshots

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0879300ab3e847b18755c982f327add3618d059289f628edc59f79b0033e9c3d`)
- Verified `stateRoot`: `sha256-743dc8064b044fa6791ec8b43aa7187c7463c809ad36c23811944255104b3efc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/consul-service-mesh-raft-acl-wan-ops-pack/build.mjs
node examples/consul-service-mesh-raft-acl-wan-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
