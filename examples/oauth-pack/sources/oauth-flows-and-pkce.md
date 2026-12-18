# OAuth 2.1 flows and PKCE

OAuth 2.1 consolidates RFC 6749, 6750 and the Security Best Current Practice, and
removes the flows that leaked tokens. This note is an original summary.

## Roles

Resource owner (the user), client (the app), authorization server (issues tokens),
resource server (accepts them).

## Authorization code + PKCE (the recommended flow)

```
GET /authorize?response_type=code
    &client_id=...&redirect_uri=...&scope=...&state=...
    &code_challenge=<BASE64URL(SHA256(verifier))>&code_challenge_method=S256
```

The user authenticates, the server redirects back with `code` and `state`, and the
client exchanges the code:

```
POST /token
grant_type=authorization_code&code=...&redirect_uri=...
&client_id=...&code_verifier=<verifier>
```

PKCE binds the code to the client that started the flow. It is required for public
clients and recommended for confidential ones: a code intercepted from a redirect
is useless without the verifier.

## Other flows

- **Client credentials**: machine-to-machine, no user, no PKCE.
- **Device authorization** (RFC 8628): for TVs and CLIs; the user enters a code on a
  second device.
- **Refresh token**: long-lived grant to mint new access tokens.

## What 2.1 removes

- The **implicit grant** (`response_type=token`), because tokens appear in the URL
  fragment and leak through history and referrers.
- The **resource owner password credentials** grant, because the client sees the
  password.

## Parameters that matter

- `state`: opaque anti-CSRF value bound to the user's session, echoed back and checked.
- `scope`: space-delimited, least privilege, server-side allowlist.
- `redirect_uri`: exact match against the registered value.
- `nonce`: for OpenID Connect, binds the ID token to the request.
- `resource` (RFC 8707): the intended resource server, to prevent token reuse.
