# Legal starter pack

An original Apache-2.0 Knowledge Pack of fictional Harbor and Pine LLP office policies: client intake, conflict checks, document retention, confidentiality, and client communication.

This pack is a sample for orientation. It is not legal advice, not medical advice, and not compliance advice. It uses original fictional text. No real client or firm data is included.

## Verified image pin

- `skills.v5` SHA-256: `6988862fd3346c9744d5a84029fcc173647704fffb1d03230d5cf6e68345fbef`
- `stateRoot`: `sha256-e89f7b244a6287d1194fb40527a2e80c8aa41bb7d478acf6636099b6050c7cd0`

The same pin is recorded in `verification/pins.json`. After editing any skill, rebuild the image and update these two values from `pins.json`.

## Install from Hub

The published Hub pack is `hiveforensicsai/legal-starter@1.0.0`. The published sha256 is `6988862fd3346c9744d5a84029fcc173647704fffb1d03230d5cf6e68345fbef`.

```bash
knolo add hiveforensicsai/legal-starter@1.0.0
```

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/legal-starter-pack/build.mjs
node examples/legal-starter-pack/verify.mjs
```

The verifier starts the real local `@knolo/mcp` stdio server, runs `knolo_search`, exports, verifies, and cites the receipt, rejects a tampered digest, and checks `questions.json`. That file uses `knolo-eval-questions-v1` and includes one abstention.

## Mount and query locally

Write a `knolo-mcp.json` that mounts `verification/skills.v5` with `verification/policy.json`, pin `sha256` and `stateRoot` from `verification/pins.json`, principal `box:reader`, and a local `auditDir`. Start `packages/mcp/bin/knolo-mcp.mjs --config` with that file. Search stays on stdio.

A receipt proves integrity against the pin. It does not mean a policy statement is true or that the sample is advice.
