---
name: ansible-serial-rollouts-and-handlers
description: Prevent fleet-wide outages during Ansible updates using serial canary batches, max_fail_percentage aborts, and validate hooks.
---
# Safe Rolling Updates & Config Validation

## Fleet Rollout Safety
- Apply disruptive updates using progressive `serial: [1, "10%", "25%"]` batches paired with `max_fail_percentage: 0` on the canary batch to halt bad configs immediately.
- Pass `validate:` hooks on critical templates (e.g. `validate: 'nginx -t -c %s'` or `visudo -cf %s`) so broken syntax is rejected before overwriting the live file or notifying restart handlers.
- Use `meta: flush_handlers` before post-task health checks to verify restarted services actually serve traffic before moving to the next batch.
