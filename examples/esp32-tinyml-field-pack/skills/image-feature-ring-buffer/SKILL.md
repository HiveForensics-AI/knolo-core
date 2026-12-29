---
name: image-feature-ring-buffer
description: Extract multi-scale spatial, color, gradient, and LBP features from 96x96 RGB frames in a single pass with a 5-row stack ring buffer.
---

# Single-Pass Image Feature Ring Buffer

When a classic ESP32 lacks RAM for a full CNN activation arena, a single-pass
feature extractor over a 96x96 RGB frame can feed a compact linear or
hierarchical softmax classifier while adding zero bytes of heap.

## EXIF Orientation Parity

Smartphone field photos often store portrait orientation in EXIF metadata while
raw pixel rows stay rotated 90 degrees. Apply `ImageOps.exif_transpose()` before
center-cropping and resizing during training so training views match the exact
frame layout sent to the microcontroller.

## Streaming Ring Buffer Design

Keep only the rows needed by local operators on the stack:

- `float lum_ring[5][96]` (1,920 B) holds the current row and the four preceding
  rows so step-1 gradients (`dx`, `dy`), step-4 multi-scale gradients (`dx4`,
  `dy4`), 4-neighbor Local Binary Pattern histograms, and 3x3 Laplacian texture
  responses execute in one pass.
- `float prev_row_exg[96]` (384 B) supports vertical Excess Green (`ExG`)
  gradient accumulation without caching the full `ExG` plane.
- Accumulate means and variances in `double` for numerical stability on sums of
  squares across 9,216 pixels, then cast finished features to `float32` before
  standardization (`clamp((f - mu) * inv_sd, -4.0f, 4.0f)`).

## Hierarchical Head for Small Classes

When images naturally group into coarse taxa or species (for example, crop
type followed by growth stage), split a 9-class flat softmax into a coarse
binary gate multiplied by per-group stage heads (`p(stage) = p(group) *
p(stage | group)`). This reduces destructive gradient interference across
unrelated classes and typically cuts weight count while improving holdout F1.
