---
name: idempotent-roles-and-molecule-verification
description: Guarantee repeat runs produce zero unexpected changes on fleet hosts.
---
# Idempotent Role Design & Molecule Convergence Tests

## Operational Guidance
- Run molecule test (converge + idempotence + verify) and ansible-lint --strict in CI so every role passes a second run with changed=0.
- Prefer native Ansible modules with explicit state and backup parameters over raw shell/command tasks, using changed_when/failed_when whenever shell is unavoidable.
