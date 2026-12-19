# OpenID Connect flows and tokens

OpenID Connect (OIDC) is an identity layer on top of OAuth 2.0. It adds an ID token
that says who the user is. This note is an original summary of the OIDC Core 1.0
concepts.

## Roles

- **End-user**: the person.
- **Relying Party (RP)**: the application that wants to know who the user is.
- **OpenID Provider (OP)**: the identity service that authenticates the user and
  issues tokens.

## The ID token

A JWT with these claims:

| Claim | Meaning |
| --- | --- |
| `iss` | Issuer identifier (the OP) |
| `sub` | Subject, a locally unique stable id at the issuer |
| `aud` | Audience, the RP's client_id |
| `exp` / `iat` | Expiry and issue time |
| `nonce` | Binds the token to the request that started the flow |
| `azp` | Authorized party, when `aud` has several values |
| `at_hash` / `c_hash` | Binds an access code or access token to the ID token |

`sub` is scoped to the issuer: `(iss, sub)` is the identity, never `sub` alone.

## Authorization code flow

1. RP redirects to `authorization_endpoint` with `client_id`, `redirect_uri`,
   `response_type=code`, `scope=openid ...`, `state`, `nonce`, and PKCE
   (`code_challenge`, `code_challenge_method=S256`).
2. OP authenticates the user and redirects back with `code` and `state`.
3. RP exchanges the code at `token_endpoint` with its client authentication and the
   `code_verifier`.
4. OP returns `id_token`, `access_token`, and optionally `refresh_token`.

`state` protects the redirect against CSRF; `nonce` protects the ID token against
replay; PKCE protects the code against interception.

## Discovery and keys

`/.well-known/openid-configuration` lists the endpoints and `jwks_uri`. The RP fetches
the OP's signing keys from there and must handle key rotation and unknown `kid`.
