---
name: analytics-identity-merging-and-group-analytics
description: Prevent merged-user corruption in PostHog/Amplitude by calling identify() with immutable internal IDs, calling reset() on logout, and attaching B2B organization groups.
---
# Identity Resolution & B2B Group Analytics

## Identity Hygiene
- Call `identify(user.immutableId, { plan, role })` strictly on login/signup using an immutable internal UUID (never mutable email addresses and never `'null'` / `'anonymous'` / `'0'` placeholder strings, which merge thousands of unrelated users into one giant corrupted profile!).
- Always call `reset()` on logout so a second person signing in on a shared workstation does not inherit the prior user's distinct ID.
- For B2B SaaS, attach organization/account group analytics (`posthog.group('company', orgId)`) on both client and server events so retention and activation roll up accurately per company.
