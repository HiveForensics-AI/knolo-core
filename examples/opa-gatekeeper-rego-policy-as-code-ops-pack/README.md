# Open Policy Agent (OPA) & Gatekeeper Rego Policy-as-Code Enforcement Pack

Original Apache-2.0 engineering runbook covering OPA bundle signing, Rego unit testing, Gatekeeper warn-to-deny rollout, and admission latency guardrails.

## Included Skills
- `rego-testing-and-signed-policy-bundles` - Signed OPA Bundles & Deterministic Rego Test Suites
- `gatekeeper-progressive-enforcement-and-exemptions` - Gatekeeper Dry-Run/Warn Rollout & System Namespace Exemptions

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4e867354cadbe7ae55f1e9924072d3338cc6ece2319b9f54664756c4cd70f62f`)
- Verified `stateRoot`: `sha256-28f24b768f5f973066c6127ddc5710209910a9ea123b1280bdd6d5e2d846abaf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opa-gatekeeper-rego-policy-as-code-ops-pack/build.mjs
node examples/opa-gatekeeper-rego-policy-as-code-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
