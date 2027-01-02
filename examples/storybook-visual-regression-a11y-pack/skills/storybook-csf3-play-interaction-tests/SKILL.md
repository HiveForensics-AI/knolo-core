---
name: storybook-csf3-play-interaction-tests
description: Turn Storybook component stories into fast headless regression tests using CSF3 play functions, MSW mocks, and frozen dates.
---
# Storybook CSF3 & Headless Interaction Testing

## Story Architecture
- Author stories in Component Story Format 3 (CSF3) with explicit `args` covering edge states (empty, loading, error, long text/RTL, dark mode) and attach `play` functions using `@storybook/test` (`within`, `userEvent`, `expect`) to verify interactive states.
- Freeze dynamic clocks/randomness and mock network calls via `msw-storybook-addon` inside story `parameters.msw` so `storybook` tests never hit live backends or produce date-dependent diffs.
- Execute the full story matrix headlessly in CI via `@storybook/test-runner` or Vitest Storybook addon.
