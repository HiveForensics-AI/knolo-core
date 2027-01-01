# Asterisk PBX PJSIP Migration, TLS/SRTP Media, ARI REST Security & Anti-Fraud Pack

Original Apache-2.0 engineering runbook covering Asterisk chan_pjsip transport hardening, allowguest=no anti-fraud controls, ARI/AMI loopback isolation, and RTP diagnostics.

## Included Skills
- `pjsip-transports-and-toll-fraud-guards` - chan_pjsip TLS Transports & Toll-Fraud Prevention
- `ami-ari-loopback-and-least-privilege` - AMI/ARI Loopback Binding & Scoped Permissions
- `rtp-diagnostics-and-config-reload-safety` - RTP Port Hygiene, PJSIP Logging & Safe Reloads

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 32df849031ace794a5fc8f1b2a97f6b40458124ccf1f2e119adfcda3387b5045`)
- Verified `stateRoot`: `sha256-f37815fdb32c9790cbf5d73ea34acf775c64675af44dbb47d1d6b3961d929c8c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/asterisk-pjsip-tls-srtp-ari-fail2ban-ops-pack/build.mjs
node examples/asterisk-pjsip-tls-srtp-ari-fail2ban-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
