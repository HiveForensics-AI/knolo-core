# HashiCorp Consul Raft Quorum, Default-Deny ACLs & Service Mesh Intentions Knowledge Pack

Production operations for Consul 3/5-node Raft consensus servers, default-deny ACL token scoping, and Connect mTLS L4/L7 intentions.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `e5aa873f72b3f459b8ac895f76918f91f55494a24883046f23b675059eab3b91` |
| State   | `sha256-d5926c6723e8608f910d74e7b1084135b6d01241c677cc869f1a13e83c6346d1` |
| Bundle  | `sha256-7568685fcfc800d8ee9d8ce8b895b06b7f3f964b47bc1939c2b4f0249f5b7395` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `consul-raft-quorum-snapshots` | Practical rules & verification checklist |
| `consul-acl-default-deny` | Practical rules & verification checklist |
| `consul-connect-mtls-intentions` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/consul-service-mesh-pack/build.mjs
node examples/consul-service-mesh-pack/verify.mjs
```
