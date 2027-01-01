# ZeroMQ (libzmq) CurveZMQ Encryption, DEALER/ROUTER Async Framing, HWM & Heartbeats Pack

Original Apache-2.0 engineering runbook covering ZeroMQ CurveZMQ keypairs, thread-safety boundaries, high-water-mark backpressure, and ZAP authentication.

## Included Skills
- `curvezmq-and-zap-authentication` - CurveZMQ End-to-End Encryption & ZAP Peer Auth
- `dealer-router-framing-and-hwm-backpressure` - DEALER/ROUTER Identity Framing & HWM Backpressure
- `socket-thread-affinity-and-heartbeats` - Thread Ownership Rules & Dead-Peer Heartbeats

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 52a397d402bf1125aae08e6590314e47367dd3066bb907fb239ba0744a446ccf`)
- Verified `stateRoot`: `sha256-123aec2a39859d7b08d317dd93c31e7cd17bde75871a0b51c8cdca408a06ee9d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zeromq-curve-encryption-dealer-router-patterns-pack/build.mjs
node examples/zeromq-curve-encryption-dealer-router-patterns-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
