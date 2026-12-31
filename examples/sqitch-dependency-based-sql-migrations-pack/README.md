# Sqitch Native-SQL Dependency Migrations, Deploy/Revert/Verify Scripts, Tag Releases & Multi-Engine Operations Pack

Original Apache-2.0 engineering runbook covering Sqitch plan-based DAG dependencies, mandatory verify scripts, reversible migrations, and CI deploy/revert/redeploy drills.

## Included Skills
- `deploy-revert-verify-triad-in-ci` - Enforcing the Deploy/Verify/Revert Triad in CI
- `dag-dependencies-and-release-tagging` - Explicit DAG Dependencies & Release Tagging Discipline
- `registry-schema-isolation-and-target-aliases` - Isolated Registry Schema & Credential-Free Target Config

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 806887c1e5c2ee7f75c236c4b847bcdee4c5d9b71eff0ebbb29059aa9027a09a`)
- Verified `stateRoot`: `sha256-4bc37ed0230ff99e3f57d7badd9e6acf8d5c08e7c12315e231bb2ce29d74f0bb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sqitch-dependency-based-sql-migrations-pack/build.mjs
node examples/sqitch-dependency-based-sql-migrations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
