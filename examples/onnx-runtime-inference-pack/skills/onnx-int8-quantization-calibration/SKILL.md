# ONNX Runtime INT8 Quantization & Calibration Hygiene

## Operational Rules
- Use static QDQ quantization with a representative calibration dataset (typically 200 to 1,000 production-like samples) for CNN and vision models; reserve dynamic quantization primarily for transformer linear layers on CPU.
- Exclude numerically sensitive layers (such as final classification logits, LayerNorm, or embedding projections) via `nodes_to_exclude` whenever accuracy drops exceed the evaluation budget.
- Run `onnxruntime.quantization.shape_inference.quant_pre_process` before quantizing so symbolic shapes and constant folding produce clean QDQ graphs.
- Benchmark both latency and task accuracy on target CPU/GPU instruction sets (VNNI, AVX-512, Tensor Cores) because unaccelerated INT8 ops can run slower than FP16.

## Verification Checklist
- Compare FP32 vs quantized model accuracy metrics on a held-out validation split before promotion.
- Confirm p50/p99 latency and memory footprint meet serving SLO targets on target hardware.\n