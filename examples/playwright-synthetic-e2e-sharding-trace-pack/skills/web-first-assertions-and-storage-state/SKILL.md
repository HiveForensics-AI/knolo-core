---
name: web-first-assertions-and-storage-state
description: Eliminate brittle sleep timers and cut E2E authentication overhead.
---
# Web-First Auto-Retrying Assertions & Auth storageState Reuse

## Operational Guidance
- Use Playwright role/label/testid locators with auto-retrying web-first assertions (await expect(locator).toBeVisible()) and ban hard-coded waitForTimeout calls.
- Authenticate once in a setup project saving storageState JSON per role so parallel spec files start logged in immediately.
