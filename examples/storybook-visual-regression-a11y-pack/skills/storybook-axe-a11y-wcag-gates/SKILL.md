---
name: storybook-axe-a11y-wcag-gates
description: Catch accessibility regressions at the component level by gating Storybook CI on @storybook/addon-a11y axe-core assertions.
---
# Component-Level Accessibility Gates

## WCAG Enforcement
- Enable `@storybook/addon-a11y` globally and run `axe-core` assertions in CI for every story, failing PRs on new `critical` or `serious` WCAG 2.1 AA violations (contrast ratio, missing labels, invalid ARIA roles).
- Assert keyboard navigation (`Tab`, `Enter`, `Escape`, arrow keys) and focus trapping inside modal/dropdown `play` functions.
- Require explicit code-review justification and ticket links for any story-level `a11y.config.rules` disable override.
