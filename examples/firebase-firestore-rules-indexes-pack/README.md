# Firebase Firestore Security Rules Testing, Composite Indexes & Contention Shards Knowledge Pack

Serverless NoSQL engineering for Cloud Firestore Security Rules unit tests, 1-write/sec hot-document sharding, composite index governance, and read-cost control.

## Included Skills
- `firestore-security-rules-and-emulator-tests` - Default-Deny Rules, Field-Level Allowlists & Automated Emulator Unit Tests
- `firestore-hot-documents-and-distributed-counters` - 1-Write/Sec Contention Limits, Distributed Counter Shards & Monotonic ID Avoidance
- `firestore-read-costs-indexes-and-aggregation` - Server-Side count()/sum() Aggregations, Cursor Pagination & Composite Index GitOps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8e02c58c94389d2d2a72c1fce1ba1416b94fc2275b70476522c7d87c9ffc5701`)
- Verified `stateRoot`: `sha256-adb00e095670f539c5e7010b14a9095393d7a57ade79d473a122cda2064dd862`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/firebase-firestore-rules-indexes-pack/build.mjs
node examples/firebase-firestore-rules-indexes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
