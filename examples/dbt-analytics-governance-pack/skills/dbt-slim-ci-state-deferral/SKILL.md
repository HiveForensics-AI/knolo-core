# dbt Slim CI, State Comparison & Source Freshness Gates

## Operational Rules
- Run pull-request CI with `dbt build --select state:modified+ --defer --state ./prod-manifest` against the latest production `manifest.json` so CI builds and tests only changed models and their direct descendants into an isolated PR schema.
- Schedule `dbt source freshness` ahead of daily mart builds and fail or alert when upstream ingestion lags past `error_after` SLAs before publishing stale executive dashboards.
- Drop temporary PR schemas automatically on merge or close so CI runs never leak stale tables and warehouse storage costs.
- Pin `dbt-core` and adapter minor versions in lockfiles and avoid unpinned `git` package refs in `packages.yml`.

## Verification Checklist
- Confirm PR CI jobs pull a fresh production `manifest.json` artifact and execute only `state:modified+`.
- Verify `dbt source freshness` exits cleanly on current upstream tables.\n