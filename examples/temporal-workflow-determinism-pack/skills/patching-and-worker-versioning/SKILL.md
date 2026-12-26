# Temporal Patching & Worker Build-ID Versioning

## Safe Code Evolution
When modifying workflow logic with in-flight executions, never delete or reorder existing commands directly. Use `patched(patchId)` (TypeScript/Python) or `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` (Go) to branch cleanly between legacy replay paths and new executions.

## Three-Stage Patch Lifecycle
1. **Introduce Patch:** Guard new code behind `if (patched("v2-billing"))`, keeping the legacy branch intact for replaying histories that lack the marker.
2. **Deprecate Patch:** Once all pre-patch workflows have closed (verified via Visibility query `TemporalChangeVersion != "v2-billing"`), replace `patched()` with `deprecatePatch("v2-billing")` and remove the old branch.
3. **Remove Marker:** After all workflows containing the marker complete, delete `deprecatePatch()` completely.

## Worker Versioning Best Practices
- Pin Build IDs on Task Queues for blue/green rollouts so old workflows stay pinned to compatible worker builds while new workflows start on the latest default build.
- Never rename a registered Workflow Type or Activity Type in-place without an alias or versioned routing rule.
