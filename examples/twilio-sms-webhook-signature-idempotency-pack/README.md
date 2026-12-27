# Twilio X-Twilio-Signature Verification, Messaging Services & Opt-Out Compliance Knowledge Pack

Programmable telecom reliability for Twilio webhook HMAC validation, Messaging Service sender pools, SMS pumping fraud guards, and TCPA/A2P 10DLC compliance.

## Included Skills
- `twilio-webhook-signature-and-idempotency` - Mandatory X-Twilio-Signature Validation, Exact Public URL Reconstruction & Status Idempotency
- `twilio-sms-pumping-fraud-and-verify` - SMS Pumping / Toll-Fraud Defense, Twilio Verify API & Geo-Permission Allowlists
- `twilio-messaging-services-and-opt-out` - Messaging Services, A2P 10DLC/Sender Compliance & STOP/HELP Opt-Out Sync

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e48255f46b8c9362838ddb3f3919fc8b157c01d0bb6121f4702a9dd30e762d68`)
- Verified `stateRoot`: `sha256-8bc8f9ee6d9910dc5ffa59c3ceec93b827ad8f46065621468f4fec8eb4ec7cbd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/twilio-sms-webhook-signature-idempotency-pack/build.mjs
node examples/twilio-sms-webhook-signature-idempotency-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
