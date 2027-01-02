---
name: sonarqube-clean-as-you-code-gates
description: Enforce sustainable code quality in SonarQube by gating PRs on New Code conditions (0 new bugs/vulns, >=80% new coverage) instead of legacy debt.
---
# SonarQube Clean-as-You-Code Quality Gates

## Quality Gate Standards
- Configure `sonarqube` PR quality gates around **New Code** (`0` new bugs, `0` new vulnerabilities, `100%` new security hotspots reviewed, `< 3%` new duplication, `>= 80%` coverage on new lines) so legacy repos adopt strict hygiene immediately without blocking every PR on historical debt.
- Set `sonar.qualitygate.wait=true` in CI with shallow clone disabled (`fetch-depth: 0`) so SonarQube accurately resolves git blame, changed lines, and PR branch diff boundaries.
- Feed real coverage reports (`lcov.info`, `jacoco.xml`, `coverage.xml`) into the scanner and explicitly exclude generated protobuf/migration code via `sonar.exclusions`.
