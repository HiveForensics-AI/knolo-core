# CORS (Fetch Standard) — origin and simple requests

CORS lets a browser page read a cross-origin HTTP response. An origin is
scheme, host, and port; two URLs share an origin only if all three match. A
cross-origin request is simple when its method is GET, HEAD, or POST and its
headers are limited to the CORS-safelisted set, and its Content-Type is one of
application/x-www-form-urlencoded, multipart/form-data, or text/plain. A
simple request is sent directly; the response carries
Access-Control-Allow-Origin, which must equal the page origin or be the
wildcard star, or the browser blocks the page from reading the body.
