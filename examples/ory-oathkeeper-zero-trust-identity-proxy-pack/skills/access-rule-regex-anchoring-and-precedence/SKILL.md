---
name: access-rule-regex-anchoring-and-precedence
description: Anchor Oathkeeper access rule URL matchers and strip spoofing headers before forwarding upstream.
---
# Anchored Oathkeeper Access Rules & Header Spoofing Prevention

## Operational Guidance
- Use exact anchored glob or regex patterns in Oathkeeper match.url rules and avoid overlapping catch-all routes that could unintentionally match with the anonymous authenticator instead of cookie_session.
- Always overwrite or strip trusted identity headers (X-User-Id, Authorization) via the header or id_token mutator so external callers cannot smuggle spoofed upstream identity claims.
