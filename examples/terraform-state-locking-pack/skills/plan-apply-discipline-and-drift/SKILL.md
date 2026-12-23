# Saved Plans, Drift Detection, and Destroy Guardrails

Running `terraform apply` directly without pinning a reviewed plan file allows intervening changes or upstream provider updates to alter what gets destroyed between review and execution.

## Deterministic CI/CD execution

- Run `terraform plan -out=tfplan.bin` in the review stage, inspect every `-/+` (replace) and `-` (destroy) action explicitly, and run `terraform apply tfplan.bin` strictly against that exact saved plan artifact (ensuring encrypted ephemeral storage for `tfplan.bin` because plan files can also contain sensitive values).
- Never use `-target=` as routine deployment workflow; reserve targeted applies strictly for emergency recovery and immediately follow up with a full untargeted `plan` to confirm convergence.

## Guarding stateful infrastructure and catching drift

- Add `lifecycle { prevent_destroy = true }` on stateful resources (production databases, KMS keys, audit S3 buckets, DNS hosted zones) so an accidental module refactor aborts during `plan` instead of deleting data.
- Schedule periodic read-only drift checks (`terraform plan -detailed-exitcode -refresh-only`, exit code `2` indicates out-of-band console edits) and reconcile drift via PRs rather than silently overwriting manual emergency fixes.
