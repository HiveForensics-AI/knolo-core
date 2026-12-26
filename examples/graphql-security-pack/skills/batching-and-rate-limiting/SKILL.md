# Batching Attacks, Cost Budgets, and Persisted Queries

## Hazard

Standard HTTP rate limiters count requests per IP or token, not operations executed. In GraphQL, an attacker can bundle 500 login or OTP-verification mutations into a single HTTP POST using either JSON array batching (`[{query: ...}, ...]`) or GraphQL alias batching (`m1: verifyOtp(...), m2: verifyOtp(...)`), bypassing brute-force protections in one round trip.

## Checklist

1. **Disable HTTP array batching by default**: Reject JSON array request bodies unless a specific trusted client requires batching, and when enabled, cap batch length tightly (for example max 5 operations) and charge each operation against the rate limiter.
2. **Limit mutations per document**: Restrict sensitive authentication and financial mutations (login, password reset, OTP verification, payout) to at most one invocation per GraphQL document—reject aliased duplicates at validation time.
3. **Cost-based rate limiting**: Deduct computed query complexity points from a per-viewer token bucket rather than counting raw HTTP requests alone.
4. **Use strict persisted-query allowlists in production**: For first-party web and mobile clients, deploy build-time allowlisted persisted queries (mapping SHA-256 document hashes to approved operations) and reject arbitrary ad-hoc queries on public endpoints. Note that Automatic Persisted Queries (APQ) alone is a bandwidth optimization, not a security allowlist.

## Verification

- Send a JSON array of 10 operations to the GraphQL endpoint and confirm it is rejected or strictly bounded.
- Send a single document containing 5 aliased calls to a login/OTP mutation and confirm validation rejects it before any credential check runs.
