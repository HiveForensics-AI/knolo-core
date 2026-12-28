---
name: awx-workflows-surveys-and-job-slicing
description: Prevent human error in self-service AWX Job Templates using multiple-choice Surveys, Workflow Approval gates, and concurrent job slicing.
---
# Self-Service Guardrails & Workflow Approvals

## Operational Safety
- Replace free-text `extra_vars` inputs with typed **Surveys** (multiple-choice dropdowns, regex-validated strings, min/max integer bounds) so self-service operators cannot inject arbitrary Jinja2 expressions or target the wrong environment.
- Build production **Workflow Job Templates** chaining `Dry-Run (--check --diff)` -> `Approval Node` (requiring peer sign-off) -> `Apply` -> `Post-Verify`, with failure notification webhooks to Slack/PagerDuty.
- Use **Job Slicing** (`job_slice_count`) for large 1,000+ host fleets and set `timeout` + `Allow Simultaneous: false` on stateful templates to prevent overlapping runs.
