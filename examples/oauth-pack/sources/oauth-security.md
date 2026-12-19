# OAuth security pitfalls

This note is an original summary of the OAuth 2.0 Security Best Current Practice
(RFC 9700 lineage) and the common implementation mistakes.

## Redirect URI

- Exact match, no prefix or wildcard.
- No open redirectors on the registered host, or the code/token leaks.
- Reject `redirect_uri` values with userinfo (`https://trusted.com@evil.com`) or
  backslashes.
- Native apps should use loopback or a claimed https scheme, not custom schemes
  that any app can register.

## Authorization code

- One-time use. A second exchange with the same code must revoke the tokens issued
  for it (code reuse detection).
- Short lifetime (seconds to minutes).
- PKCE `S256` only; `plain` is a downgrade. The server must reject a missing
  verifier when a challenge was sent.

## CSRF and state

`state` binds the callback to the initiating session. A callback without a checked
`state` lets an attacker log the victim into the attacker's account (login CSRF).

## Mix-up attacks

With multiple authorization servers, an attacker can trick the client into sending
the code to the wrong AS. Bind the issuer to the flow and verify `iss` in the
authorization response (RFC 9207).

## Token leakage

- Referrer headers, browser history, logs, and analytics on the redirect page.
- `Referrer-Policy: no-referrer` and no third-party scripts on the callback.
- Tokens must not appear in the URL fragment of the code flow.

## Consent phishing

A legitimate-looking app name with broad scopes can trick a user into granting access.Show the scopes plainly, mark unverified apps, and let users review grants.

## Client authentication

- Confidential clients must authenticate at the token endpoint (secret, mTLS, or
  private_key_jwt). A secret in a mobile app is not confidential.
- `client_secret_basic` and `client_secret_post` are both defined; pick one and
  enforce it.

## Resource server checks

A bearer token is not authorization by itself: check audience, scope, expiry, and
revocation, and never trust `alg: none` or a token signed with a public key as an HMAC
secret (algorithm confusion).
