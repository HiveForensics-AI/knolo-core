# FreeSWITCH Softswitch & Media Server, Sofia SIP TLS/SRTP, ESL Automation & Failover Pack

Original Apache-2.0 engineering runbook covering FreeSWITCH Sofia SIP profiles, mandatory SRTP/DTLS media encryption, Event Socket Layer (ESL) security, and dialplan hygiene.

## Included Skills
- `sofia-tls-srtp-and-acl-lockdown` - Sofia SIP Profiles, Mandatory TLS/SRTP & Strict ACLs
- `esl-loopback-and-call-rate-limits` - Event Socket Layer (ESL) Lockdown & CPS Guardrails
- `fs-cli-diagnostics-and-rtp-port-hygiene` - fs_cli Live Diagnostics, RTP Port Ranges & Core Dumps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4646a0faa43015c46c58627eb73109116118ae17436d780f56cddada943a4e98`)
- Verified `stateRoot`: `sha256-a7d4ad931db93fa0803167ebc29e0d8e8e727dc9f6e8e05c2527e959504f425c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/freeswitch-sip-sofia-tls-srtp-esl-scaling-pack/build.mjs
node examples/freeswitch-sip-sofia-tls-srtp-esl-scaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
