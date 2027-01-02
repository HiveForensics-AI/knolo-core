# MLflow Model Registry Aliases & Champion/Challenger Promotion

## Operational Rules
- Use mutable Model Registry aliases (`@champion`, `@challenger`, `@staging`) and immutable model version tags instead of deprecated `Staging`/`Production` stage strings so multiple serving pipelines can target explicit deployment aliases independently.
- Load models in serving infrastructure via `models:/<model_name>@champion` with explicit version resolution logged at startup for instant rollback to the prior version number.
- Gate alias promotion to `@champion` on automated offline evaluation benchmarks (`mlflow.evaluate`) and shadow-traffic latency checks rather than manual ad-hoc clicks.
- Never delete or overwrite artifacts belonging to a registered model version referenced by an active serving alias.

## Verification Checklist
- Confirm every production serving deployment logs the resolved numeric model version alongside the alias.
- Verify rollback from `@champion` to the previous version completes cleanly via alias reassignment.\n