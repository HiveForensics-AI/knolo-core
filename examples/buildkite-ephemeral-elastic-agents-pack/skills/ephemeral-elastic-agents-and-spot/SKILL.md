---
name: ephemeral-elastic-agents-and-spot
description: Run Buildkite agents with --disconnect-after-job on Spot instances with automatic interruption retries.
---
# Ephemeral Single-Job Agents, AWS Elastic Stack & Spot Interruption Retries

## Clean Builds & Cost Efficiency
- Launch agents with `--disconnect-after-job` (ephemeral VM/pod per job) so residual build artifacts, env vars, or compromised npm scripts never persist between jobs.
- Configure `retry.automatic` specifically for `exit_status: -1` (agent lost) and `255` (Spot termination) with `limit: 2` while keeping real test failures (`exit_status: 1`) fail-fast.
