---
name: replication-plugin-and-sshd-tuning
description: Replicate refs reliably to read-only CI mirrors and size SSHD/HTTPD thread pools for bot fleets.
---
# Mirror Replication Plugin & SSH/HTTP Pool Tuning

## Operational Guidance
- Configure replication.config with remoteNameStyle, replicationDelay, and separate authGroup scopes so CI runners fetch from mirrors instead of saturating the primary Gerrit node.
- Tune sshd.threads, sshd.batchThreads, and core.packedGitLimit to prevent large CI git-clone spikes from starving interactive code reviews.
