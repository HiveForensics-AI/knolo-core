---
name: run-all-blast-radius-and-provider-cache
description: Guard terragrunt run-all with --queue-exclude-dir, parallelism bounds, and shared provider cache servers.
---
# Blast-Radius Guardrails on run-all & Provider Cache Speedups

## Operational Guidance
- Restrict terragrunt run-all plan/apply in CI strictly to changed units (--queue-include-units-reading / Git diff scoping) and never run unrestricted run-all destroy across production accounts.
- Enable Terragrunt built-in provider cache (TG_PROVIDER_CACHE=1) and cap --parallelism so multi-stack CI runs avoid duplicate gigabyte provider downloads and cloud API rate-limit errors.
