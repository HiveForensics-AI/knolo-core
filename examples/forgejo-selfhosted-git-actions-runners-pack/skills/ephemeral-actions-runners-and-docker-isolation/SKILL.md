---
name: ephemeral-actions-runners-and-docker-isolation
description: Isolate Forgejo Actions runners with rootless containers or LXC/VM sandboxes and narrow runner labels.
---
# Isolated Forgejo Actions Runners & Secret-Safe PR Policies

## Operational Guidance
- Run forgejo-runner daemons on dedicated worker hosts using isolated ephemeral containers (or rootless Podman/LXC VMs) rather than host-shell mode so untrusted PR workflows cannot access the Forgejo database or SSH keys.
- Tag privileged deployment runners with explicit labels (deploy-prod) restricted to protected repositories and branches while keeping general build runners separated for pull-request CI.
