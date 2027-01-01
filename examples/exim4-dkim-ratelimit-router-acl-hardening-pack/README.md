# Exim 4 Production MTA, ACL Rate Limits, DKIM/SRS Routing, TLS & Queue Operations Pack

Original Apache-2.0 engineering runbook covering Exim 4 acl_smtp_rcpt/data hardening, outbound DKIM signing, authenticated submission rate limits, and exiqgrep queue triage.

## Included Skills
- `acl-ratelimiting-and-relay-hardening` - ACL Rate Limiting, Submission Auth & Open-Relay Guards
- `dkim-signing-and-srs-forwarding` - Transport DKIM Signing & SRS Envelope Rewriting
- `exiqgrep-and-retry-queue-hygiene` - exiqgrep Queue Diagnostics & Frozen-Message Cleanup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0a74d57200bba1c9f9337b3defe8f2f01491ba8a0787b32cb5c7eb86e50ce390`)
- Verified `stateRoot`: `sha256-dcaabcb23ce31e07373ad546f79eb331724c42c7942626575a6b7d20cc7449ee`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/exim4-dkim-ratelimit-router-acl-hardening-pack/build.mjs
node examples/exim4-dkim-ratelimit-router-acl-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
