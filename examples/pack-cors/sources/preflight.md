# CORS — preflight and credentialed requests

A non-simple request, for example PUT or DELETE or a JSON body or a custom
header, triggers a preflight: the browser sends an OPTIONS request with
Access-Control-Request-Method and Access-Control-Request-Headers, and the
server must answer with Access-Control-Allow-Methods and
Access-Control-Allow-Headers that permit them, or the browser blocks the
real request. When the page sends credentials, the request sets
Access-Control-Allow-Credentials and the server must echo the exact origin;
the wildcard star is not allowed with credentials. A preflight response can be
cached with Access-Control-Max-Age. CORS is a browser-side read guard, not an
authentication mechanism.
