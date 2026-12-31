---
name: dbt-metric-governance-and-pr-previews
description: Define Lightdash metrics declaratively in dbt schema.yml and spin up ephemeral lightdash preview projects on PRs.
---
# Declarative dbt Metric Governance & PR Preview Projects

## Operational Guidance
- Version all Lightdash dimensions, metrics, and joins inside dbt schema.yml files and run lightdash validate in CI so renamed warehouse columns never silently break production charts or dashboards.
- Use lightdash start-preview on pull requests to let analysts inspect updated dashboards against dev schemas, tearing previews down cleanly with lightdash stop-preview on merge.
