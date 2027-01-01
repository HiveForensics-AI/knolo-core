---
name: filesystem-native-stacks-and-git-hygiene
description: Keep Dockge stacks 100% portable as standard compose.yaml files without vendor lock-in.
---
# Filesystem-Native /opt/stacks Layout & Git Versioning

## Operational Guidance
- Mount /opt/stacks identically on host and inside the Dockge container (DOCKGE_STACKS_DIR=/opt/stacks) so relative bind paths match whether deployed from Dockge UI or docker compose CLI.
- Track /opt/stacks/*/compose.yaml in a private Git repository (with .env excluded via .gitignore and backed up encrypted separately).
