---
name: storybook-visual-regression-stability
description: Eliminate false-positive pixel diffs in Storybook visual regression pipelines by waiting for fonts, disabling CSS transitions, and pinning viewports.
---
# Visual Regression Stability

## Zero-Noise Snapshots
- Await `document.fonts.ready` and inject a test-only CSS rule disabling CSS animations/transitions (`animation-duration: 0s !important; transition-duration: 0s !important;`) during snapshot capture.
- Render visual baselines inside a pinned Linux/Docker browser container so macOS vs Linux font anti-aliasing differences never trigger spurious diffs.
- Snapshot critical responsive breakpoints (mobile 375px, tablet 768px, desktop 1280px) for layout-sensitive primitives.
