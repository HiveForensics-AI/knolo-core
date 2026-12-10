# HTTP status codes (RFC 9110) — the five classes

The first digit of a status code names its class. 1xx is informational: the
request was received and processing continues. 2xx is success: the request
was received, understood, and accepted. 3xx is redirection: further action
is needed to fulfil the request. 4xx is client error: the request contains
bad syntax or cannot be fulfilled as sent. 5xx is server error: the server
failed to fulfil an otherwise valid request. A client treats an
unrecognised code as the x00 code of its class. For example, an unknown 471
is handled like 400. [RFC 9110, section 15](https://www.rfc-editor.org/rfc/rfc9110.html#section-15)
