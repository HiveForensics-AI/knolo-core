---
name: sveltekit-form-actions-and-csrf
description: Build resilient mutations in SvelteKit using server form actions, fail(400) validation responses, and strict checkOrigin CSRF protection.
---
# Form Actions & CSRF Defense

## Mutation Discipline
- Prefer `+page.server.ts` `actions` paired with `use:enhance` for form mutations so flows degrade gracefully without JS and automatically invalidate relevant `load` data.
- Return structured validation errors via `return fail(400, { field, error })` without echoing submitted password fields back into the payload.
- Keep `kit.csrf.checkOrigin: true` enabled in production (default) and verify explicit authorization in every action and `+server.ts` endpoint—do not rely solely on layout `load` redirects.
