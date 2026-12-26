# ONNX Runtime Execution Providers & Optimized Model Caching

## Operational Rules
- Specify an explicit ordered `providers` list (for example `['CUDAExecutionProvider', 'CPUExecutionProvider']`) and assert `session.get_providers()` contains the expected accelerator at startup so silent CPU fallbacks never pass health checks.
- Pre-serialize offline graph optimizations (`ORT_ENABLE_ALL` with `optimized_model_filepath`) during container build or warmup so cold starts skip repeated layout fusion passes.
- Use `IOBinding` when running on GPU Execution Providers to keep input/output tensors pinned in device memory and avoid redundant host-to-device copies per inference.
- Pin ONNX opset versions and validate numerical parity (`rtol/atol`) against PyTorch/JAX reference outputs in CI whenever upgrading ONNX Runtime versions.

## Verification Checklist
- Confirm startup logs verify the active Execution Provider matches target hardware.
- Verify golden-input inference outputs stay within tolerance bounds across engine updates.\n