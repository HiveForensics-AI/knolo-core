---
name: sveltekit-server-load-and-secret-isolation
description: Prevent secret leaks and cross-user state contamination in SvelteKit by keeping credentials in +page.server.ts and never storing user data in module-level stores.
---
# SvelteKit Server Isolation & SSR State Safety

## Security Invariants
- Place database queries, private tokens, and `$env/static/private` imports exclusively in `+page.server.ts`, `+layout.server.ts`, or `*.server.ts` modules (`sveltekit` enforces server-only module boundaries at build time).
- Never write request-specific user state into module-level `writable()` stores on the server, because module singletons are shared across concurrent SSR requests and will leak data between users; pass data via `event.locals` and `load()` return values (or Svelte context).
- Always use the `fetch` argument passed into `load({ fetch })` rather than global `fetch` so cookies and relative URLs resolve consistently during SSR.
