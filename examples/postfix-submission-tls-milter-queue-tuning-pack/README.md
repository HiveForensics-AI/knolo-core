# Postfix Production MTA, Submission 587/465 TLS, Milter Pipelines & Queue Hygiene Pack

Original Apache-2.0 engineering runbook covering Postfix master.cf submission hardening, DANE/MTA-STS outbound TLS, postscreen anti-abuse, and deferred queue diagnostics.

## Included Skills
- `submission-tls-and-sasl-isolation` - Submission/Submissions TLS & SASL Relay Isolation
- `postscreen-and-milter-ordering` - postscreen Pre-Filtering & Milter Pipeline Ordering
- `queue-diagnostics-and-bounce-protection` - Deferred Queue Triage & Outbound Rate Limiting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e79f94fb873618fa9c94d152543abb199103cf315aabe424d045f048cebbc998`)
- Verified `stateRoot`: `sha256-9283ebbe61356839c403a262da7883c780c39b132c7db744c4b3069adeee0cbd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/postfix-submission-tls-milter-queue-tuning-pack/build.mjs
node examples/postfix-submission-tls-milter-queue-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
