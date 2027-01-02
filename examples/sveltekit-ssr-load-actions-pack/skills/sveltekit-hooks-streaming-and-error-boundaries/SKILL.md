---
name: sveltekit-hooks-streaming-and-error-boundaries
description: Compose auth and security headers cleanly in SvelteKit hooks.server.ts, stream slow secondary data safely, and sanitize unexpected errors.
---
# Hooks Composition & Error Handling

## Runtime Patterns
- Compose authentication, CSP headers, and request logging in `src/hooks.server.ts` using `sequence(...)`, attaching verified session claims to `event.locals`.
- Stream non-critical secondary data by returning unawaited Promises from `+page.server.ts` `load()` (with attached `.catch()` handlers) while awaiting critical above-the-fold data for SEO.
- Implement `handleError` in `hooks.server.ts` to log full stack traces internally while returning only an opaque `errorId` and safe message to clients.
