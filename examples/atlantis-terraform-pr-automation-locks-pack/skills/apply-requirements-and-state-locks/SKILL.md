---
name: apply-requirements-and-state-locks
description: Enforce approved, mergeable, and undiverged Atlantis apply_requirements to prevent out-of-band state drift.
---
# Atlantis Apply Requirements & Pull-Request Lock Hygiene

## Operational Guidance
- Configure server-side repos.yaml with apply_requirements: [approved, mergeable, undiverged] on production stacks so engineers cannot run atlantis apply until peer review passes and the branch includes latest main.
- Enable automerge or enforce immediate merge after successful atlantis apply so PR-level Atlantis directory locks never stay stale and block sibling infrastructure PRs.
