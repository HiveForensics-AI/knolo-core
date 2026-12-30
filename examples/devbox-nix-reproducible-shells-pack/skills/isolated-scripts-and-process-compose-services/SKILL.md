---
name: isolated-scripts-and-process-compose-services
description: Define repeatable devbox run scripts and isolated local Postgres/Redis services without host port collisions.
---
# Repeatable Devbox Scripts & Isolated Local Services

## Operational Guidance
- Keep shell.init_hook fast, idempotent, and side-effect-free (no network installs on shell entry) while placing lint, test, and migration commands under devbox.json scripts for identical local and CI invocation.
- Scope local Devbox plugin services (PostgreSQL, Redis, MinIO) to project-local data directories and configurable ports so switching between multiple git worktrees never corrupts shared databases.
