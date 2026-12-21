---
name: adaptive-dpr-budget
description: Keep canvas sharp on phones without melting low-end GPUs: adaptive devicePixelRatio with a pixel budget.
---

# adaptive-dpr-budget

Rendering at full `devicePixelRatio` on a 3x phone triples fill cost and
stutters; capping at 1x makes text and sprites blurry. Budget total pixels.

## Rule

Pick DPR from a pixel budget, then degrade if frame time stays high:

```js
function pickDpr(w, h){
  const budget = 2_200_000; // ~1080p worth of pixels
  const byBudget = Math.sqrt(budget / (w * h));
  return Math.max(1, Math.min(window.devicePixelRatio || 1, 2, byBudget));
}
canvas.width = Math.round(cssW * dpr);
canvas.height = Math.round(cssH * dpr);
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
```

Debounce resize/orientation handling, and reduce expensive effects
(`shadowBlur`, large gradients) before reducing resolution further.

## Check

On a high-DPR viewport assert `canvas.width > cssW` (sharp) and
`canvas.width * canvas.height <= budget * 1.1` (bounded). Measure median
frame time during play; it should stay under the display interval.

## Failure signature

Blurry sprites after a performance fix, or a hot phone and dropped frames
after a sharpness fix. Both mean DPR was set by a constant instead of a
budget shared between the two concerns.
