# Middleware Chain Ordering, Rate Limiting & Buffering

## Deterministic Request Filtering
- Order middlewares deliberately on every `IngressRoute`: apply `IPAllowList` / `RateLimit` / `InFlightReq` **before** expensive `ForwardAuth`, `Compress`, or `Retry` middlewares so abusive traffic is shed cheaply at the edge.
- Pair `RateLimit` (`average` + `burst`) with `InFlightReq` (`amount`) and `Buffering` (`maxRequestBodyBytes`) to protect backend event loops from slowloris uploads and oversized JSON payloads.
- Keep `PassHostHeader: true` (default) unless forwarding to external SaaS origins that require SNI/Host rewriting, and enable `Headers` middleware (`stsSeconds`, `contentTypeNosniff`, `frameDeny`) consistently across public routers.\n