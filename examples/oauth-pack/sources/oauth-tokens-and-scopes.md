# OAuth tokens and scopes

This note is an original summary of token semantics in RFC 6749/6750 and the security
best current practice.

## Access tokens

An access token is an opaque bearer credential unless the deployment defines
otherwise. Whoever holds it can use it, so it must travel only over TLS and be
treated as a secret.

- `Authorization: Bearer <token>` on requests.
- Lifetime short (minutes), audience-restricted, and scope-limited.
- A JWT access token is self-contained but must still be validated: issuer,
  audience, expiry, signature against the AS's keys, and `scope`/`scp`.

## Refresh tokens

- Rotate on use and revoke the old one (rotation with reuse detection).
- Bind to the client (sender-constrained or client-authenticated).
- Longer lifetime implies stronger storage: never in `localStorage` if avoidable.
- Revocation must be honored by the resource server (introspection or short
  access-token lifetime).

## Scopes

`scope` is a space-delimited set of strings defined by the resource server. Rules:

- Downscope on refresh: a client may ask for fewer, never more.
- Check scope server-side per endpoint, not in the client.
- Do not pack a permission decision into the scope string (`admin` is not a substitute for a policy check).
- Scopes are not audiences: a token for one resource server may be useless or dangerous at another.

## Token types and sender constraint

Bearer tokens can be replayed by anyone who steals them. DPoP (RFC 9449) binds the
token to a client key with a proof JWT, and mTLS (RFC 8705) binds it to a certificate.
For high-value APIs, require one of them.

## Introspection and revocation

- RFC 7662 introspection lets a resource server ask the AS whether a token is live.
- RFC 7009 revocation lets a client drop a token.
- Introspection responses are untrusted until authenticated (the endpoint is
  protected with client credentials).

## Errors

`invalid_request`, `invalid_client`, `invalid_grant`, `unauthorized_client`,
`unsupported_grant_type`, `invalid_scope`. The redirect error (`?error=...`) must not
be reflected blindly into the page.
