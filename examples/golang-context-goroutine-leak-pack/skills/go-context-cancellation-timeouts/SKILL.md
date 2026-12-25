---
name: go-context-cancellation-timeouts
description: Passing ctx as first parameter, always deferring cancel(), and setting http.Client/Transport timeouts in Go.
---

# Go Context Propagation, Defer Cancel & Outbound HTTP Deadlines

## Context & Transport Hygiene
- Pass context.Context as the first parameter of every I/O function and always call defer cancel() immediately after context.WithTimeout/WithCancel so timer resources are released before deadline expiration.
- Never use http.DefaultClient (which has zero timeout); construct a shared http.Client with explicit DialContext timeout, TLSHandshakeTimeout, ResponseHeaderTimeout, and IdleConnTimeout, and always drain and close resp.Body.
