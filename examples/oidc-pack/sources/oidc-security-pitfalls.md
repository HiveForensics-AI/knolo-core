# OIDC security pitfalls

This note is an original summary of the OIDC Core and OAuth 2.0 Security Best Current
Practice guidance, written as a checklist.

## Redirect URI

- Register exact redirect URIs. Prefix or wildcard matching lets an attacker redirect
  the code to their host.
- Reject a redirect with a different scheme, host, port, or path.
- `state` must be bound to the user's session before the redirect is followed.

## Code interception and PKCE

Public clients (SPA, mobile, CLI) cannot keep a secret. Use PKCE (`S256`) for every
client, and one-time codes with a short lifetime.

## Mix-up attack

With several OPs, an attacker can make the RP send a code to the wrong OP's token
endpoint. Bind the OP issuer to the flow (store `iss` with the state) and compare it
on the callback.

## Token leakage

- Do not put tokens in URLs or logs.
- Use the fragment or form post response mode if the code must not hit the server log.
- Set `Referrer-Policy` and avoid third-party scripts on the callback page.

## Implicit and hybrid flows

`response_type=id_token token` returns tokens in the fragment, where history, extensions,
and referrers can leak them. Prefer the code flow with PKCE.

## Session issues

- `prompt=none` must not silently reuse an unrelated OP session; check
  `auth_time`/`max_age`.
- Rotate the RP session id after login (fixation).
- Logout must invalidate the RP session, not only the OP one.

## Misc

- Validate `iss` on every token, including tokens from a JWKS you cached.
- Do not accept a token signed with a key marked `enc` for signature verification.
- Clock skew is a small bounded allowance, not "ignore exp".
- `sub` is pairwise per-sector in some OPs: do not compare `sub` across issuers.

## Relationship to Knolo receipts

An ID token and a Knolo receipt both bind a claim to a key. Neither proves the
underlying fact: the ID token says the OP authenticated someone, and the receipt says
what was queried and returned. Both need a separate policy decision.
