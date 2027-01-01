# Kamailio SIP Proxy & Registrar, Dispatcher Failover, RTPEngine Media & Pike Anti-Flood Pack

Original Apache-2.0 engineering runbook covering Kamailio stateless/stateful routing, dispatcher active OPTIONS probes, pike/htable flood defense, and SIP TLS/SRTP.

## Included Skills
- `dispatcher-probing-and-failover-routes` - Dispatcher Active Probing & Failure-Route Failover
- `pike-htable-and-sip-tls-hardening` - Pike Flood Defense, IP Banning & Mandatory SIP TLS
- `kamcmd-diagnostics-and-sngrep-hygiene` - kamcmd Live Telemetry & Config Reload Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1a0203a7daf263d6bceee68cebb7ab34d6b7f33eddab6209ce674b2f2ee2609a`)
- Verified `stateRoot`: `sha256-5dfef50fe8fa7ed0ec8650d74b71637e2b3f52f93ffa48f6385ef6bd47a07677`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kamailio-sip-proxy-dispatcher-rtpengine-tls-pack/build.mjs
node examples/kamailio-sip-proxy-dispatcher-rtpengine-tls-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
