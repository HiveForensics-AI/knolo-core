# LiveKit WebRTC SFU Multi-Region Mesh, Redis Signaling & Egress Recording Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering LiveKit UDP/ICE/TURN port sizing, multi-node Redis room routing, Egress headless Chrome scaling, and token TTL hygiene.

## Included Skills
- `ice-udp-turn-and-host-networking` - WebRTC UDP Port Sizing, Host Networking & TLS TURN Fallback
- `redis-routing-and-short-lived-jwt-grants` - Multi-Node Redis Routing & Scoped Participant JWT Grants
- `egress-worker-isolation-and-drain` - Egress Worker Isolation & Graceful Media Node Draining

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 534365f8bef42c43c3070a7c0257c5bdc7de4fb3146c96e15849cd234183ff45`)
- Verified `stateRoot`: `sha256-bb36c7cc853aabbd26bf7d84d2f43cee5ba2891a63bc749667a6939f3f9f5e64`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/livekit-webrtc-sfu-mesh-egress-pack/build.mjs
node examples/livekit-webrtc-sfu-mesh-egress-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
