---
name: tag-based-acls-and-key-expiry
description: Eliminate human user ownership on production servers and lock down lateral movement.
---
# Tag-Based Workload ACLs & OAuth Ephemeral Auth Keys

## Operational Guidance
- Enroll servers with Tailscale OAuth client credentials and explicit tag:prod-* tags instead of personal accounts so employee offboarding never breaks infrastructure connectivity.
- Replace default allow-all ACL rules with least-privilege group-to-tag port policies validated by automated ACL tests in Git.
