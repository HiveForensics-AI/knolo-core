---
name: int16-weight-quantization
description: Apply symmetric per-tensor int16 quantization to compact neural and linear models and prove parity against float32 inference.
---

# Symmetric int16 Weight Quantization

Symmetric per-tensor `int16` quantization cuts model weight flash usage in half
compared to `float32` while preserving full `float32` prediction quality on
small tabular MLPs and linear classifiers without requiring an integer-only
runtime library.

## Formula

For each weight tensor `W`:

```text
max_abs = max(abs(W))
scale   = max_abs / 32767.0   (use 1.0 when max_abs <= 1e-12)
q       = clamp(round(W / scale), -32767, 32767)   // stored as int16_t
w_hat   = float(q) * scale                          // dequantized in registers
```

Keep 1D biases, feature standardization vectors (`mu`, `inv_sd`), output scales,
and the scalar `scale` factors in `float32`. For typical 5 KB to 15 KB embedded
models, storing biases and normalization vectors in `float32` adds only a few
hundred bytes while preventing cumulative offset drift.

## Parity Verification

Before flashing hardware or trusting header serialization:

1. Parse the generated C `weights.h` file directly in an independent runtime
   (for example, Node.js using `Int16Array` and `Math.fround`, or a host C test
   compiled with `-O2`).
2. Replay every validation input row using single-precision `float32` math.
3. Assert classification agreement equals `1.0000` (or explicitly report every
   flipped sample) and regression `maxAbsDiff` stays within expected rounding
   precision (half an output decimal unit when comparing against formatted CSV
   outputs: `0.0005` for 3-decimal output, `0.05` for 1-decimal output).

## Common Pitfalls

- Do not quantize `1 / std` into `int16`; feature scales often span 4+ orders
  of magnitude and lose significant digits.
- Avoid asymmetric zero-points unless a layer is strictly nonnegative; extra
  per-element offsets add flash overhead and ALU work for negligible gain in
  `int16`.
