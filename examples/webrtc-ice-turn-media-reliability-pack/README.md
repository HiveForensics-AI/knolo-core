# WebRTC ICE/TURN Relay, Simulcast & Media Congestion Control Knowledge Pack

Original Apache-2.0 engineering runbook covering WebRTC ICE candidate gathering, TURN TLS fallback, SFU simulcast/SVC layer switching, and jitter-buffer diagnostics.

## Included Skills
- `ice-gathering-and-turn-fallback` - ICE Candidate Trickling, TURN TLS 443 & NAT Traversal
- `simulcast-svc-and-gcc-congestion` - Simulcast Layer Selection, TWCC & GCC Bandwidth Estimation
- `dtls-srtp-and-signaling-glare` - DTLS-SRTP Handshake Hardening & Perfect Negotiation Glare Control

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0bc5746d9c84734e9fb5d334f7e9136d8c3d6360240d18dd36acebaa7d891106`)
- Verified `stateRoot`: `sha256-5f46242940cf2e1da0f1d432d0541d5cb40b76d3e970d981b792c7f68f5b1b02`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/webrtc-ice-turn-media-reliability-pack/build.mjs
node examples/webrtc-ice-turn-media-reliability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
