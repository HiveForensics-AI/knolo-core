# Declarative State Refactoring (`moved`, `import`, `removed`)

Imperative `terraform state mv` and `terraform state rm` commands mutate remote state outside code review, leaving zero Git history and breaking downstream environments.

## Prefer declarative HCL refactoring blocks

- Use `moved { from = aws_s3_bucket.logs to = module.audit.aws_s3_bucket.logs }` when renaming resources or extracting modules: `plan` shows an explicit move with zero destroy/recreate, works identically across dev/staging/prod, and stays auditable in PR diffs.
- Use `import { to = ... id = "..." }` blocks (Terraform 1.5+ / OpenTofu 1.6+) to adopt existing cloud resources through normal PR review and `plan` verification instead of one-off `terraform import` shell commands.
- Use `removed { from = ... lifecycle { destroy = false } }` (Terraform 1.7+ / OpenTofu 1.7+) to detach a resource from state cleanly without destroying the underlying cloud object.

## When imperative surgery is unavoidable

- Always take an immutable backup snapshot first (`terraform state pull > pre-change.tfstate.backup` stored securely outside Git) and verify `terraform plan` reports `No changes` immediately afterward.
