---
name: vue-pinia-ssr-and-store-hygiene
description: Prevent cross-request state leaks and broken reactivity in Vue 3 + Pinia apps using per-request createPinia() and storeToRefs().
---
# Pinia Store Reactivity & SSR Isolation

## State Management Rules
- Always instantiate a fresh `createPinia()` per SSR request (never reuse a module-level Pinia instance across requests) and serialize `pinia.state.value` cleanly to avoid cross-user data leaks and hydration mismatches.
- Use `storeToRefs(store)` when destructuring reactive state or getters from a `pinia` store; destructuring actions directly is safe, but destructuring state properties directly drops reactivity.
- Avoid calling `useStore()` at module top level before `app.use(pinia)` runs; invoke store composables inside `setup()`, route guards, or actions.
