---
name: backlog-limit-and-immutable-mode-safety
description: Prevent lost kernel audit events under burst load and lock rules until reboot.
---
# Backlog Sizing & Immutable Mode (-e 2) Safety

## Operational Guidance
- Raise -b 8192 (or higher on busy container hosts) and set space_left_action/admin_space_left_action carefully so disk exhaustion alerts without unexpectedly halting servers.
- Append -e 2 in 99-finalize.rules only after validating all rules in staging, since immutable mode requires a full host reboot to modify audit rules.
