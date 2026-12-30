---
name: wadm-declarative-manifests-and-spread
description: Schedule wasmCloud components across edge/cloud hosts using wadm OAM YAML manifests with spreadscaler rules.
---
# Declarative wadm OAM Scheduling & Multi-Region Spreadscalers

## Operational Guidance
- Deploy applications via version-controlled wadm OAM manifests pinned to immutable OCI component digests (oci://registry/app@sha256:...) using spreadscaler requirements (zone, arch, env) to balance replicas across edge and cloud hosts.
- Verify wadm application status reaches Deployed cleanly after every manifest update and avoid imperative wash start/link mutations in production lattices.
