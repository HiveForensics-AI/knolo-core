# H2O High-Performance HTTP/2 & HTTP/3 QUIC Server, mruby Filters, Early Hints & TLS Pack

Original Apache-2.0 engineering runbook covering H2O HTTP/3 QUIC listeners, TLS session ticket rotation, mruby request filters, and reverse-proxy streaming tuning.

## Included Skills
- `http3-quic-and-tls-ticket-rotation` - HTTP/3 QUIC Listeners & Session Ticket Key Rotation
- `mruby-handlers-and-reproxy-headers` - Safe mruby Request Filters & Upstream Reverse Proxying
- `early-hints-and-graceful-restarts` - 103 Early Hints Preloading & Graceful Server Restarts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a8c8961509d2e6a83ea549611d560fbbe545d5671cabf23bce6269b34cfeb165`)
- Verified `stateRoot`: `sha256-bc17dda865abae51f86128efef4a5982687754330696071b6d75701e63965a14`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/h2o-http3-quic-mruby-edge-server-pack/build.mjs
node examples/h2o-http3-quic-mruby-edge-server-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
