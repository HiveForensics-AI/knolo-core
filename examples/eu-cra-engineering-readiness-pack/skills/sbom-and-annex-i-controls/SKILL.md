# CRA Article 13 and Annex I engineering controls (SBOM and secure-by-default)

Use this checklist to prepare product security architecture, machine-readable SBOMs, update pipelines, and technical documentation ahead of the **2027-12-11** full application milestone.

## Annex I Part I: essential product properties

Verify and attach evidence for each applicable property based on the product's cybersecurity risk assessment:

- **No known exploitable vulnerabilities at release:** Run automated dependency audits, SAST, and release-blocking triage prior to shipping. Document risk acceptance for any unresolved non-exploitable finding.
- **Secure by default:** Ship with least-privilege permissions, disabled unused network ports/services, no hardcoded/default universal passwords, and clear reset mechanisms.
- **Attack-surface minimization:** Restrict exposed interfaces, validate all untrusted inputs at boundaries, and enforce explicit timeouts/rate limits.
- **Integrity and confidentiality:** Protect sensitive data in transit and at rest with modern vetted cryptography; verify integrity of code, configuration, and commands against unauthorized tampering.
- **Resilience and recovery:** Support safe failure modes, graceful degradation, and authenticated rollback/recovery without leaving unencrypted artifacts behind.
- **Security update mechanism:** Ship timely, signed, verified security updates free of charge (automatic by default where appropriate, with opt-out and notification controls).

## Annex I Part II: vulnerability handling and SBOM requirements

1. **Machine-readable SBOM (Software Bill of Materials):**
   - Generate an automated SBOM on every release in a standard machine-readable format (CycloneDX or SPDX).
   - Cover at minimum top-level dependencies (and maintain full transitive lockfile resolution internally to enable rapid vulnerability impact lookup).
   - Pin SBOM artifacts to the exact release commit, container digest, or binary SHA-256 checksum.
2. **Continuous vulnerability monitoring and remediation:**
   - Monitor CVE/GHSA/OSV feeds against the shipped SBOMs for every supported version branch.
   - Maintain a documented patch cadence and backport policy covering the declared **support period**.
   - Publish security advisories with affected versions, fixed versions, severity, and remediation steps once patches are released.
3. **Coordinated vulnerability disclosure (CVD) and security testing:**
   - Operate a documented CVD policy and regular security review/testing schedule (fuzzing, integration tests, dependency review).
   - Provide a secure mechanism to disseminate patches without exposing unpatched users unnecessarily.

## Technical documentation file (Annex VII)

Prepare a single versioned directory per major release containing:

- General product description, architecture overview, and supported environments.
- Design, development, and cybersecurity risk-assessment summary.
- Declared support period and rationale.
- SBOM archive linked by cryptographic digest (SHA-256) and generation tool version.
- Test reports, vulnerability handling process description, and EU Declaration of Conformity (once applicable).
- Links to harmonised standards or common specifications applied (with gap notes for any partial application).

## Source trail

- Regulation (EU) 2024/2847, [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2024/2847/oj), Articles 13 and 31 and Annexes I and VII, checked 2026-12-30.

This pack is an engineering readiness aid, not legal advice or a conformity certificate.
