---
name: race-detector-and-pprof-safety
description: Catch data races pre-merge and capture live flamegraphs safely.
---
# Mandatory -race CI Testing & Internal-Only pprof Diagnostics

## Operational Guidance
- Run go test -race -count=1 ./... and govulncheck ./... in CI, and bind net/http/pprof exclusively to a localhost/internal diagnostics port never routed through public ingress.
- Handle SIGTERM with http.Server.Shutdown(ctx) and drain worker pools cleanly before exiting.
