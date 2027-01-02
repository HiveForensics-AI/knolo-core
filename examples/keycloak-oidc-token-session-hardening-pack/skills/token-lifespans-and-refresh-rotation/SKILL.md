# Short-Lived Access Tokens & RefreshTokenRotationReuse Detection

## Containing Stolen Token Blast Radius
- Keep Access Token Lifespan short (`5` minutes) because JWT access tokens cannot be revoked cleanly without per-request introspection.
- Enable **Revoke Refresh Token** with `Refresh Token Max Reuse = 0` (`RefreshTokenRotationReuse`) on public clients so every refresh rotates the token and any replay of an already-rotated token immediately invalidates the entire user session.
- Validate `iss`, `aud` (add explicit Audience Protocol Mapper per backend API rather than trusting default `account`), `exp`, and `alg` (pin `RS256`/`ES256`, reject `none`) on every resource server using cached JWKS keys.\n