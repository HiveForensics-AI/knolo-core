---
name: netstack-gso-and-syscall-compatibility
description: Optimize gVisor netstack throughput with GSO/checksum offload and audit unsupported syscalls cleanly.
---
# Netstack Throughput Tuning & Syscall Compatibility Audits

## Operational Guidance
- Enable --net-raw=false and verify netstack GSO/software checksum offload settings so gVisor pods saturate gigabit pod networks while still isolating the host TCP/IP stack from packet parsing bugs.
- Enable structured strace/debug logging only in staging (--debug-log, --strace) to diagnose unimplemented ioctls or syscalls before promoting third-party runtimes onto gVisor nodes.
