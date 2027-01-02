---
name: k6-soak-spike-and-loadgen-hygiene
description: Uncover connection/memory leaks with multi-hour k6 soak tests while keeping load generators lean via discardResponseBodies and ulimit checks.
---
# Soak Testing & Load-Generator Hygiene

## Test Execution
- Complement 5-minute stress tests with 2–6 hour **soak tests** at 60–75% peak RPS to surface slow memory leaks, DB connection pool creep, and file-descriptor exhaustion.
- Enable `discardResponseBodies: true` globally (overriding with `{ responseType: 'text' }` only on requests whose body is parsed) to cut k6 generator RAM and GC overhead dramatically.
- Verify load-generator CPU (<70%), ephemeral port range (`ip_local_port_range`), and `ulimit -n` before attributing errors to the target system.
