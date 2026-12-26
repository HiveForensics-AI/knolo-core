# Dagster Software-Defined Assets & Declarative Lineage

## Operational Rules
- Model every persistent table, feature view, or ML artifact as a `@asset` with explicit upstream `deps` or parameter dependencies rather than opaque task-based ops so data lineage and staleness are tracked automatically.
- Inject external connections (warehouses, S3 clients, API tokens) strictly through typed `ConfigurableResource` classes so unit tests swap in lightweight mocks without monkeypatching globals.
- Emit structured `Output(..., metadata={...})` metrics (row count, byte size, min/max event timestamp) on every materialization for historical trend visibility in the Dagster UI.
- Isolate unrelated team codebases into separate Code Locations so a syntax or dependency error in one repository cannot bring down another team's schedules.

## Verification Checklist
- Run `dagster definitions validate` in CI to verify all assets, resources, and schedules load cleanly.
- Confirm unit tests materialize core assets offline using stubbed `ConfigurableResource` instances.\n