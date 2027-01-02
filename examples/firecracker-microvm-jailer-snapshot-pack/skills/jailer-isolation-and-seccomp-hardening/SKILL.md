# Firecracker Jailer Chroot, UID Isolation & Seccomp Boundaries

## Mandatory Multi-Tenant Containment
Never launch bare `firecracker` processes directly for untrusted multi-tenant workloads.
- Always spawn microVMs through the Firecracker `jailer` binary with a unique non-root `--uid`/`--gid` per VM, dedicated `--chroot-base-dir`, `--new-pid-ns`, and cgroups v2 CPU/memory ceilings so even a hypothetical VMM bug cannot reach host filesystems or sibling microVMs.
- Keep Firecracker's default strict seccomp-bpf filter enabled (`--seccomp-level 2`); never pass `--no-seccomp` in production.
- Disable Simultaneous Multithreading (SMT/Hyper-Threading) or strictly pin each microVM's vCPUs to dedicated physical core pairs on untrusted multi-tenant hosts to mitigate cross-VM speculative execution side channels.\n