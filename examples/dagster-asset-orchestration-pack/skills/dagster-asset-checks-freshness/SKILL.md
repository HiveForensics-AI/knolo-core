# Dagster Asset Checks, Blocking Gates & Freshness Policies

## Operational Rules
- Attach `@asset_check(blocking=True)` checks for critical invariants (zero null primary keys, schema parity, row-count non-regression) so corrupt upstream materializations halt downstream mart propagation immediately.
- Use `AssetCheckSeverity.WARN` for soft anomaly detectors (distribution drift, unusual volume dips) and `ERROR` for hard contract violations.
- Pair `AutomationCondition.eager()` or `FreshnessPolicy` with explicit `allow_missing_partitions` rules so downstream assets refresh predictably without cascading on incomplete inputs.
- Monitor daemon health (`dagster-daemon` liveness for schedules, sensors, and run queue) with alerting on heartbeat gaps >2 minutes.

## Verification Checklist
- Confirm a deliberately failing blocking `@asset_check` prevents downstream dependent assets from running.
- Verify `dagster-daemon` status reports all daemons healthy in production.\n