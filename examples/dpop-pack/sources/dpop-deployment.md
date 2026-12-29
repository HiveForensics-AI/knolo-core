# DPoP deployment notes

This note collects the operational issues when DPoP is deployed next to PKCE, OIDC,
and refresh rotation.

## Interaction with PKCE

PKCE binds the authorization code to the client that started the flow; DPoP binds the
tokens to a key. They are complementary and should both be used. A stolen code without
the verifier is useless, and a stolen token without the key is useless.

## Key lifetime and storage

- The proof key lives with the client. In a browser, a non-extractable WebCrypto key
  in IndexedDB is better than a key exported to `localStorage`.
- Losing the key means losing the refresh token. A recovery flow must exist.
- Rotating the key requires a new token request; old tokens stay bound to the old key.

## Clock and replay

- `iat` needs a bounded window (for example 60 seconds) and a server clock that is
  roughly correct.
- The `jti` cache must be at least as long as the window, keyed by thumbprint + jti.
- Nonces are per-connection or per-client and rotate; a client that caches a stale
  nonce gets `use_dpop_nonce` and must retry.

## htu normalization

RFC 9449 defines `htu` without query or fragment. The server must normalize exactly the
same way (scheme/host case, default port). Behind a reverse proxy, reconstruct the
public URL, not the internal one.

## Compatibility

- Many resource servers accept only `Bearer`. DPoP-aware servers must advertise it
  (`dpop_signing_alg_values_supported`) and reject `Bearer` for bound tokens.
- Token introspection must return the `cnf` member, or the resource server cannot
  check the binding.
- Proxies and gateways that rewrite headers can strip `DPoP`; test end to end.

## What DPoP does not solve

- A malicious client that legitimately holds the key.
- XSS in the client, which can ask the browser to sign with the key.
- Authorization mistakes in the resource server.
