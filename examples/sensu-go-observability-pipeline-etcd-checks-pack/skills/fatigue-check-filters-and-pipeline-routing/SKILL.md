---
name: fatigue-check-filters-and-pipeline-routing
description: Attach Sensu fatigue_check filters and event pipelines so PagerDuty/Slack handlers stay high-signal.
---
# Fatigue-Check Filters & Declarative Event Pipelines

## Operational Guidance
- Apply Sensu event filters (is_incident, not_silenced, fatigue_check annotations) inside Pipeline resources so flapping checks aggregate cleanly instead of flooding Slack or PagerDuty.
- Manage checks, handlers, filters, and namespaces declaratively in Git using sensuctl create -f in CI with automated diff review.
