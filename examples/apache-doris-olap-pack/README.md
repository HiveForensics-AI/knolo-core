# Apache Doris Dynamic Partitions, Inverted Indexes & Workload Groups Knowledge Pack

Operational guidance for Apache Doris dynamic partition lifecycle rules, inverted index pruning on log and JSON workloads, and Workload Group CPU/memory isolation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `80c40791d9c47c0655886b4c4a53e80a567c2757dce5ea28b787af76a167244f` |
| State   | `sha256-8f2e8eaccaaebd60a99dd61c04581628e0c78b9042444f7a0bbce200fb376f33` |
| Bundle  | `sha256-d96ff8bf54f2ab1bf05e6aead06921ccb241787307f9db520155507703c542ca` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `doris-dynamic-partition-bucketing` | Practical rules & verification checklist |
| `doris-inverted-index-variant` | Practical rules & verification checklist |
| `doris-workload-group-isolation` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/apache-doris-olap-pack/build.mjs
node examples/apache-doris-olap-pack/verify.mjs
```
