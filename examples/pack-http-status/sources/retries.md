# HTTP status codes (RFC 9110) — idempotent retries and common codes

A request method is idempotent when repeating it has the same effect as one
call; GET, PUT, and DELETE are idempotent, POST is not. A client may retry an
idempotent request after a network error or a 503, but retrying a POST can
create a second resource unless the server accepts an idempotency key. 200
means success with a body; 204 means success with no body; 301 and 308 are
permanent redirects (308 preserves the method); 302 and 307 are temporary
(307 preserves the method); 401 means not authenticated; 403 means
authenticated but not permitted; 404 means not found; 409 means a state
conflict; 429 means the client sent too many requests; 500 means a server
error; 503 means the server is temporarily unable to handle the request.
