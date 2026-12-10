# HTTP status codes and idempotent retries

Idempotency concerns the intended server-side effect of repeating an identical
request. Responses can differ. For example, a DELETE that first succeeds may
return 404 when repeated. Safe methods, PUT and DELETE are idempotent.
After a connection fails before the response arrives, automatically retry a
POST only if the operation is known to be idempotent or the client can tell
the server never applied the original request. A conforming client can use
Retry-After on a 503 response to decide how long to wait.

A 200 response indicates success. A GET normally returns a representation,
while a successful HEAD has no response content. A 204 also has no content.
301 and 308 indicate a permanent redirect, and 302 and 307 a temporary one.
When following 307 or 308, the client must preserve the method. A 401
must include a WWW-Authenticate challenge applicable to the target resource. A 403 means the server
understood the request and refused it, whether or not credentials were sent.
A 404 can also conceal a resource's existence. A 409 describes a conflict
with the resource's current state. A 500 indicates an unexpected server
condition, and a 503 indicates temporary unavailability.
[RFC 9110, methods and status codes](https://www.rfc-editor.org/rfc/rfc9110.html)

A 429 indicates too many requests over a given time. The response may include
Retry-After with the time to wait before the next request.
[RFC 6585, section 4](https://www.rfc-editor.org/rfc/rfc6585.html#section-4)
