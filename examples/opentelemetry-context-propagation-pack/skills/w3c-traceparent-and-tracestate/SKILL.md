# W3C `traceparent` and `tracestate` Wire Invariants

Malformed or untrusted incoming trace headers break end-to-end correlation or let external callers force 100% sampling across backend pipelines.

## Canonical `traceparent` format (`00-<trace-id>-<parent-id>-<flags>`)

- Version `00` requires strictly 32 lowercase hex chars for `trace-id` (NOT all zeroes), 16 lowercase hex chars for `parent-id` (NOT all zeroes), and 2 hex chars for `trace-flags` (`01` = sampled).
- Reject version `ff` unconditionally; for unknown future versions (`01`..`fe`), parse the fixed 55-character prefix and ignore trailing fields rather than dropping trace continuity.
- Preserve unknown vendor entries in `tracestate` verbatim (up to 32 list members) and prepend your own vendor key rather than overwriting the header.

## Edge ingress trust boundary

- At public-facing edge proxies, DO NOT blindly trust client-supplied `traceparent` sampled flags (`01`) to force backend sampling; either start a fresh root trace with a `SpanLink` pointing to the external client context OR apply a server-side `ParentBased(AlwaysOff)` / rate-limited sampler for untrusted ingress.
