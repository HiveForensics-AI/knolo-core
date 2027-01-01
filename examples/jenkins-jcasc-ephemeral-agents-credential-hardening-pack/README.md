# Jenkins JCasC Configuration-as-Code, Ephemeral Agents, Plugin Pinning & RBAC Hardening Pack

Original Apache-2.0 engineering runbook covering Jenkins JCasC declarative setup, zero-executor controllers, ephemeral Kubernetes/EC2 agents, and credential scoping.

## Included Skills
- `jcasc-and-pinned-plugin-manifests` - JCasC Declarative Config & Pinned Plugin Versions
- `zero-executor-controller-and-ephemeral-agents` - Zero-Executor Controller & Ephemeral Build Agents
- `folder-scoped-credentials-and-script-security` - Folder-Scoped Credentials & Script Security Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 08754a39b6ddbdc1fa45915cdd87b9eacdbe6e73de77f41acb8e6079d4c811c8`)
- Verified `stateRoot`: `sha256-daffc71472660f2ad78f8d5425e468c0738ef04985a743dbc50f780c00b4ca41`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/jenkins-jcasc-ephemeral-agents-credential-hardening-pack/build.mjs
node examples/jenkins-jcasc-ephemeral-agents-credential-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
