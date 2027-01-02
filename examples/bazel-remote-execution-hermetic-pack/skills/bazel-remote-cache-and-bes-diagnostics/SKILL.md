---
name: bazel-remote-cache-and-bes-diagnostics
description: Diagnose Bazel remote cache misses using execution logs, action digest diffs, and read-only developer cache roles.
---
# Remote Cache Hit Stability & Execution Log Diffing

## Cache Governance
- Restrict `--remote_upload_local_results=true` to trusted CI runners; configure developer workstations as read-only cache consumers to prevent poisoned artifacts.
- Compare `--execution_log_compact_file` outputs between two runs with `bazel-diff` or `execlog_parser` whenever hit rates drop below target.
- Use `--remote_download_toplevel` (Build without the Bytes) so CI agents only fetch final outputs and failed test logs.
