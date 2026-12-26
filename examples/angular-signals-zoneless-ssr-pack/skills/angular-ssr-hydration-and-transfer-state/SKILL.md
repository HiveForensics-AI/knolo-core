---
name: angular-ssr-hydration-and-transfer-state
description: Eliminate duplicate API calls and SSR crashes in Angular Universal/SSR using provideClientHydration(), TransferState, and afterNextRender().
---
# SSR Hydration & Browser API Safety

## Server Rendering Rules
- Enable `provideClientHydration()` with `withHttpTransferCacheOptions` so GET requests executed during SSR are serialized in `TransferState` and reused on the client without double-fetching.
- Gate direct `window`, `document`, `localStorage`, and third-party chart DOM calls inside `afterNextRender()` or `isPlatformBrowser(PLATFORM_ID)` so Node SSR never throws `ReferenceError`.
- Keep server and client initial markup structurally identical (avoid `Date.now()` or unseeded `Math.random()` directly in templates) to prevent hydration mismatch warnings.
