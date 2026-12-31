# Evidence.dev Code-Driven SQL+Markdown BI, DuckDB Parquet Sources, CI Build Caching & Authenticated Hosting Pack

Original Apache-2.0 engineering runbook covering Evidence.dev declarative SQL sources, DuckDB static build performance, GitHub Actions scheduled rebuilds, and auth-gated static hosting.

## Included Skills
- `source-query-preaggregation-and-parquet-sizing` - Source Query Grain Sizing & Fast DuckDB-WASM Loads
- `scheduled-ci-rebuilds-and-readonly-secrets` - Event-Driven Data Rebuilds & Read-Only Source Credentials
- `authenticated-static-hosting-and-pii-exclusion` - Zero-Trust Static Hosting & Static Parquet PII Exclusion

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 045a3965b4a290678c1517b37cfd4f1c6e853c72793aafc6dd2c31d54a434454`)
- Verified `stateRoot`: `sha256-d6ace76259e4ee5c1725df05fc74f914200b84e11b6d1530b8c56789f040dbc4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/evidence-dev-sql-markdown-bi-static-cicd-pack/build.mjs
node examples/evidence-dev-sql-markdown-bi-static-cicd-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
