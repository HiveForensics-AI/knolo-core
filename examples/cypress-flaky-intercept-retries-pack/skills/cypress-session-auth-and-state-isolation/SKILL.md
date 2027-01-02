---
name: cypress-session-auth-and-state-isolation
description: Speed up Cypress test runs and enforce complete test independence with cy.session(), API-based login, and clean beforeEach seeding.
---
# Auth Caching & Independent Test State

## Isolation Rules
- Cache authenticated browser sessions across specs using `cy.session(userId, () => loginViaApi(), { validate: () => cy.request('/api/me').its('status').should('eq', 200) })` instead of driving the login UI before every test.
- Seed required state in `beforeEach` (not `afterEach`, which may not run on crashes) via fast API calls or `cy.task('db:seed')` so every `it()` block passes cleanly in isolation.
- Never rely on state left behind by a previous `it()` block.
