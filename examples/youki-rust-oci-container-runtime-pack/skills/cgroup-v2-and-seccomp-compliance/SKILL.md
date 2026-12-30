---
name: cgroup-v2-and-seccomp-compliance
description: Verify OCI runtime-spec compliance, cgroup v2 limits, and seccomp/AppArmor enforcement under youki.
---
# OCI Spec Compliance, Cgroup v2 & Seccomp Verification

## Operational Guidance
- Run the OCI runtime-tools validation suite and workload-specific seccomp/capabilities regression tests on target Linux kernel versions whenever upgrading youki binaries.
- Confirm rootless and user-namespace mappings, read-only rootfs, and dropped Linux capabilities (drop: [ALL]) enforce identically across staging and production nodes.
