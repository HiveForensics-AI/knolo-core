---
name: playwright-locators-and-web-first-assertions
description: Eliminate flaky browser tests by replacing brittle CSS selectors and arbitrary sleeps with Playwright role locators and auto-retrying assertions.
---
# Playwright Resilient Locators & Web-First Assertions

## Anti-Flake Rules
- Ban `page.waitForTimeout()` across all `playwright` suites; wait on explicit UI states using web-first assertions (`await expect(locator).toBeVisible()`, `toHaveText()`, `toHaveURL()`) that auto-retry until timeout.
- Prefer user-facing locators (`getByRole`, `getByLabel`, `getByPlaceholder`) or dedicated `getByTestId` attributes over deep CSS class chains (`div > span:nth-child(3)`).
- Chain `.filter({ hasText })` on scoped container locators to avoid strict-mode multi-element collisions.
