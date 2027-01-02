# Storybook Component Interaction Tests, Visual Snapshots & Axe Accessibility Gates Knowledge Pack

Design-system quality engineering for Storybook CSF3 play functions, deterministic visual snapshot diffs, and automated WCAG/axe accessibility checks.

## Included Skills
- `storybook-csf3-play-interaction-tests` - CSF3 Stories, play() Interaction Tests & Deterministic Mocked Data
- `storybook-visual-regression-stability` - Deterministic Visual Diffs: Webfont Loading, Animation Freeze & Viewport Matrix
- `storybook-axe-a11y-wcag-gates` - Automated Axe WCAG 2.1 AA Checks, Keyboard Focus Audits & Contrast Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dcb4a75cdd6acd123b0dbb113bec0a155b6ed6a01a3a4031fb0a1441c682f327`)
- Verified `stateRoot`: `sha256-ea1f5342a87350ed4b6ff3910e4486fcafa07a0615d76dcfa8b42b1d6d1210ac`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/storybook-visual-regression-a11y-pack/build.mjs
node examples/storybook-visual-regression-a11y-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
