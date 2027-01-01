# Clinic starter pack

An original Apache-2.0 Knowledge Pack of fictional Willow Street Clinic front-desk rules: appointment scheduling and cancellation, new patient intake, insurance questions, privacy and records requests, and after-hours handling.

This pack is a sample for orientation. It is not legal advice, not medical advice, and not compliance advice. It uses original fictional text. No real patient or clinic data is included.

## Verified image pin

- `skills.v5` SHA-256: `593e3c1770d95ace9e23cb0fe10216bb30e6ed8c32a047d5354e7df9008a5a2a`
- `stateRoot`: `sha256-46d7767973b316959e5469a8bda7c2165cc425560d0157ddfe502b0f542b3806`

The same pin is recorded in `verification/pins.json`. After editing any skill, rebuild the image and update these two values from `pins.json`.

## Install from Hub

The published Hub pack is `hiveforensicsai/clinic-starter@1.0.0`. The published sha256 is `593e3c1770d95ace9e23cb0fe10216bb30e6ed8c32a047d5354e7df9008a5a2a`.

```bash
knolo add hiveforensicsai/clinic-starter@1.0.0
```

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/clinic-starter-pack/build.mjs
node examples/clinic-starter-pack/verify.mjs
```

The verifier starts the real local `@knolo/mcp` stdio server, runs `knolo_search`, exports, verifies, and cites the receipt, rejects a tampered digest, and checks `questions.json`. That file uses `knolo-eval-questions-v1` and includes one abstention.

## Mount and query locally

Write a `knolo-mcp.json` that mounts `verification/skills.v5` with `verification/policy.json`, pin `sha256` and `stateRoot` from `verification/pins.json`, principal `box:reader`, and a local `auditDir`. Start `packages/mcp/bin/knolo-mcp.mjs --config` with that file. Search stays on stdio.

A receipt proves integrity against the pin. It does not mean a clinic rule is true or that the sample is advice.
