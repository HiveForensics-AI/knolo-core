---
name: curvezmq-and-zap-authentication
description: Secure ZeroMQ TCP transports with Curve25519 keypairs and ZAP allowlist verification.
---
# CurveZMQ End-to-End Encryption & ZAP Peer Auth

## Operational Guidance
- Generate distinct CurveZMQ keypairs per service with ZMQ_CURVE_SERVER on listeners and ZMQ_CURVE_SERVERKEY pinned on clients.
- Run an inproc://zeromq.zap.01 ZAP handler to enforce client public-key allowlists rather than accepting any Curve-encrypted peer.
