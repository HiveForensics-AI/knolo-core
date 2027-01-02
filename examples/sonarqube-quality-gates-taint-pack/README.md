# SonarQube Clean-as-You-Code Quality Gates, Taint Analysis & False-Positive Governance Knowledge Pack

Static analysis and AppSec governance for SonarQube New Code quality gates, PR decoration, cross-file taint tracking, and auditable suppression rules.

## Included Skills
- `sonarqube-clean-as-you-code-gates` - Clean-as-You-Code New Code Gates, Coverage Thresholds & PR Decoration
- `sonarqube-taint-analysis-and-hotspots` - Cross-File Taint Tracking, Security Hotspots Review & Custom Sanitizer Config
- `sonarqube-suppression-and-scanner-hygiene` - Auditable NOSONAR Bans, Scoped Token Security & Deterministic Scanner Builds

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d89065ae481202788bf6774c12c16c721567c73e6da288f67647d98c127a44b7`)
- Verified `stateRoot`: `sha256-2d7175cc1d4092a6cdd8ccf17e5d06de07560fa7d7cd70449566fe607582f4cc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sonarqube-quality-gates-taint-pack/build.mjs
node examples/sonarqube-quality-gates-taint-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
