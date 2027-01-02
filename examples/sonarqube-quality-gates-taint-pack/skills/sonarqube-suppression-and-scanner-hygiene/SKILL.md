---
name: sonarqube-suppression-and-scanner-hygiene
description: Prevent engineers from bypassing SonarQube checks silently by linting bare NOSONAR comments and scoping analysis tokens per project.
---
# Suppression Governance & Scanner Hygiene

## Governance Controls
- Disallow bare `// NOSONAR` comments in code review (or require rule-specific suppressions with a mandatory ticket/justification reason) so security rules are never silently muted alongside style warnings.
- Issue project-scoped Analysis Tokens (`sqp_*`) rather than global user tokens in CI, and rotate them on a fixed schedule.
- Run compilation before `sonar-scanner` for Java/C#/TypeScript projects so bytecode/type-checker symbols power accurate deep semantic analysis.
