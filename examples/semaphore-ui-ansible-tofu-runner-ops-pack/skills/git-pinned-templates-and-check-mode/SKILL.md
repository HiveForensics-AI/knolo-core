---
name: git-pinned-templates-and-check-mode
description: Pin Semaphore Task Templates to protected Git branches/tags and run dry-run --check/plan previews first.
---
# Protected Git Playbooks & Mandatory Dry-Run Check Templates

## Operational Guidance
- Bind production Semaphore Task Templates strictly to protected release branches or signed Git tags and provide paired Check/Plan templates (--check --diff / tofu plan) alongside Apply templates with role-restricted execution.
- Disable ad-hoc arbitrary CLI argument overrides on locked-down production templates unless explicitly vetted via Survey variables with strict type/enum validation.
