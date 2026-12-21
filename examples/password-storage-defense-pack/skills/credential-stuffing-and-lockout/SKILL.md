# Credential Stuffing and Lockout

## Hazard

Attackers replay passwords leaked from other services against a login
endpoint. Unlimited guessing, enumerable error messages, and naive account
lockouts make the attack either effective or a denial-of-service tool.

## Defences

1. Apply per-account, per-IP, and per-ASN rate limits with backoff. Use risk
   signals rather than a fixed hidden counter only; returning 429 or a generic
   challenge should not reveal whether the account exists.
2. Check new passwords and password changes against a breached-password
   list using a privacy-preserving range query (only a short hash prefix is
   sent) or a local corpus. Reject known-compromised passwords before hashing.
3. Offer phishing-resistant MFA for privileged roles and risk-based MFA for
   repeated failures, new devices, or impossible travel.
4. Avoid permanent lockout or unlimited email flooding. Use progressive
   delays, temporary blocks, and operator alerts while keeping recovery
   available through a separate rate-limited flow.
5. Require the same hashing and response-time protections on every entry
   point: API login, SSO fallback, password reset, invitation acceptance, and
   mobile clients.

## Metrics to record

- Successful and failed logins by account and source, with reason codes.
- Rate-limit and lockout decisions, including false-positive recovery.
- Breached-password rejections without recording the submitted password.
- MFA enrollment and recovery paths so an attacker cannot downgrade them.
