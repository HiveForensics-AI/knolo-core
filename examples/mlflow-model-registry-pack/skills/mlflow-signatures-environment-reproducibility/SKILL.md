# MLflow Model Signatures, Input Examples & Dependency Pinning

## Operational Rules
- Always log an explicit `ModelSignature` (via `infer_signature(X_sample, y_sample)`) and `input_example` with every `mlflow.*.log_model()` call so schema mismatches fail fast at load/inference time instead of producing silent garbage predictions.
- Pin exact transitive package versions in `pip_requirements` (or verify with `mlflow.models.predict` in a clean virtualenv) before registering a model version.
- Validate custom `PythonModel` subclasses with `mlflow.pyfunc.load_model` inside an isolated container matching the production Python minor version and CPU/GPU architecture.
- Keep secrets, API keys, and raw PII strictly out of logged parameters, tags, and `input_example` payloads.

## Verification Checklist
- Run `mlflow models build-docker` or isolated `pyfunc` load smoke tests in CI before promoting a model version.
- Confirm every registered model version includes a non-empty `signature` and clean pinned dependencies.\n