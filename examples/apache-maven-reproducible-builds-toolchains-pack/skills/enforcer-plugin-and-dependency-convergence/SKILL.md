---
name: enforcer-plugin-and-dependency-convergence
description: Catch conflicting transitive JAR versions at build time instead of ClassNotFoundException in production.
---
# maven-enforcer-plugin & Dependency Convergence

## Operational Guidance
- Enable requireUpperBoundDeps or dependencyConvergence and banDuplicateClasses via maven-enforcer-plugin in the parent POM.
- Centralize dependency versions in <dependencyManagement> BOMs and verify artifact checksums with strict checksumPolicy=fail on remote repositories.
