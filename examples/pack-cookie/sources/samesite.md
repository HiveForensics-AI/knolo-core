# HTTP cookies — SameSite values and prefix rules

SameSite has three values. Strict sends the cookie only on same-site
requests. Lax sends it on top-level GET navigations but not on cross-site
POST or subresource requests. None sends it on all cross-site requests and
requires Secure in modern browsers. A cookie name beginning with the
double-underscore prefix Host- requires Secure and no Domain, pinning it to
the host. A cookie name beginning with the double-underscore prefix Secure-
requires Secure and comes from a secure origin, so a network attacker cannot
set it from plaintext HTTP. Cookies are not shared across registrable domains
unless Domain is set and the relationship is allowed.
