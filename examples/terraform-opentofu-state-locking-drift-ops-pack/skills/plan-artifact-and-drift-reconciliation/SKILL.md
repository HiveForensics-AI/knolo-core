---
name: plan-artifact-and-drift-reconciliation
description: Ensure reviewed diffs match exactly what gets applied.
---
# Saved Plan Artifacts & Scheduled Drift Detection

## Operational Guidance
- Save binary plan files in PR pipelines (tofu plan -out=tfplan) and apply only the exact reviewed plan artifact after merge approval.
- Run scheduled read-only plan checks (-detailed-exitcode) to detect out-of-band console drift before it breaks the next release.
