---
name: deploy-revert-verify-triad-in-ci
description: Test every Sqitch change through deploy -> verify -> revert -> re-deploy in CI before merging.
---
# Enforcing the Deploy/Verify/Revert Triad in CI

## Operational Guidance
- Author real idempotent assertions in every verify/<change>.sql (checking table/column/index/privilege existence via DO blocks or SELECT 1/COUNT(*)) rather than leaving boilerplate placeholders.
- Run sqitch deploy && sqitch verify && sqitch revert -y --to @prev && sqitch deploy && sqitch verify against a fresh containerized DB in CI so broken revert scripts never block emergency rollbacks.
