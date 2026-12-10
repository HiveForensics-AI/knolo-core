# HTTP status codes (RFC 9110) — the five classes

The first digit of a status code names its class. 1xx is informational: the
request was received and processing continues. 2xx is success: the request
was received, understood, and accepted. 3xx is redirection: further action
is needed to fulfil the request. 4xx is client error: the request contains
bad syntax or cannot be fulfilled as sent. 5xx is server error: the server
failed to fulfil an otherwise valid request. A client must treat an
unrecognised code by its class.
