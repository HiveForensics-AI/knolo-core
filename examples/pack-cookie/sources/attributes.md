# HTTP cookies (RFC 6265bis) — the Set-Cookie attributes

Set-Cookie sets a name=value pair plus attributes. Domain limits the cookie
to that host and its subdomains; a host-only cookie (no Domain) goes only to
the exact host. Path limits it to that path and below. Expires and
Max-Age set lifetime; without either it is a session cookie removed when the
browser closes. Secure sends the cookie only over HTTPS. HttpOnly hides it
from JavaScript (document.cookie), which blunts cross-site scripting theft.
SameSite controls cross-site sending; it is Lax by default in modern browsers.
