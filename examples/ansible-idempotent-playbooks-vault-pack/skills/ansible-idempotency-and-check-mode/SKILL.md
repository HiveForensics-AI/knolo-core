---
name: ansible-idempotency-and-check-mode
description: Ensure Ansible playbooks produce zero unexpected changes on repeat runs by using declarative modules, creates/changed_when guards, and --check --diff.
---
# Ansible Idempotency & Check-Mode Discipline

## Playbook Quality Rules
- Prefer native idempotent `ansible` modules (`template`, `copy`, `lineinfile`, `systemd_service`, `package`) over raw `shell`/`command` tasks.
- When `command` is unavoidable, always specify `creates:`/`removes:` and explicit `changed_when:` + `failed_when:` conditions so repeat runs report `changed=0`.
- Gate production applies with `ansible-playbook --check --diff` and run Molecule or ephemeral container idempotency tests asserting the second run makes zero changes.
