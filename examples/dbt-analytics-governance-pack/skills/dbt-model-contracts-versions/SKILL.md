# dbt Model Contracts, Access Modifiers & Safe Versioning

## Operational Rules
- Enable `contract: { enforced: true }` on every public mart model consumed by BI dashboards or downstream ML pipelines so column names, data types, and `not_null` constraints are enforced at build time by the warehouse.
- Mark staging and intermediate models as `access: private` or `protected` so external consumers only `ref()` explicitly versioned public marts.
- Introduce breaking schema changes (column drops, type narrowing, grain shifts) as a new model version (`v2`) with a `deprecation_date` on `v1` rather than breaking downstream jobs in place.
- Pair structural contracts with `unique` and `relationships` data tests on every primary and foreign key.

## Verification Checklist
- Confirm every public mart defines an enforced `contract` and passes `dbt test` with zero warnings.
- Verify `dbt ls --select access:public` matches the documented analytics surface area.\n