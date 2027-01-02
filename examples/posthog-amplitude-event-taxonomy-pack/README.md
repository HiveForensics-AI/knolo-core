# PostHog & Amplitude Event Taxonomy Contracts, Identity Aliasing & PII Masking Knowledge Pack

Product analytics engineering for PostHog/Amplitude object-action event naming, anonymous-to-authenticated identify merging, server-side critical tracking, and PII scrubbing.

## Included Skills
- `analytics-event-taxonomy-and-server-tracking` - Object-Action Naming, Versioned Tracking Plans & Server-Side Revenue Events
- `analytics-identity-merging-and-group-analytics` - Correct identify() Lifecycle, Avoiding Shared-Device Contamination & B2B Group Analytics
- `analytics-pii-masking-and-session-replay` - Session Replay Input Masking, PII Property Scrubbing & Reverse-Proxy Ingestion

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1ff9085a2cc079052aac3c7e01170ff4896366b3cd54b67c3ea09ba6ee5b2de3`)
- Verified `stateRoot`: `sha256-31603dc4232ab4f02084255da8ab0eb6cf67fb145975ce8f3c3e1a3aa79c99e0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/posthog-amplitude-event-taxonomy-pack/build.mjs
node examples/posthog-amplitude-event-taxonomy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
