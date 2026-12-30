# CRA open-source software stewards (Article 24) and penalty orientation (Article 64)

Use this checklist if you are an **open-source software steward** (for example, a foundation or legal entity providing sustained support for open-source projects intended for commercial activities) or a commercial manufacturer consuming open-source components. Also includes an orientation summary of **Article 64** penalty tiers for risk prioritization.

## Article 24 obligations for open-source software stewards

The CRA establishes a lighter-touch regime for open-source software stewards compared to commercial manufacturers, with obligations effective **2027-12-11** (official Commission guidance confirms stewards are not subject to the earlier September 2026 reporting rollout):

1. **Cybersecurity policy (Article 24(1)):** Put in place and document a clear, verifiable cybersecurity policy fostering secure software development and effective vulnerability handling by developers. Cover:
   - Vulnerability intake and triage procedures (CVD / `security.txt`).
   - Patch coordination and security-advisory publication habits.
   - Secure repository governance (branch protection, MFA, pinned CI actions, signed releases where feasible).
   - Encouraging maintainers to document known dependencies and build provenance.
2. **Cooperation with market surveillance authorities (Article 24(2)):** Cooperate at the request of market surveillance authorities to mitigate cybersecurity risks posed by supported software, including providing relevant documentation where requested.
3. **Reporting duties (Article 24(3)):** Notify ENISA / designated CSIRTs of actively exploited vulnerabilities or severe incidents affecting network and information systems provided by the steward for the development of supported open-source products (following the Article 14 workflow once effective on `2027-12-11`).
4. **Steward penalty posture:** Under Article 64(10), open-source software stewards are explicitly exempted from administrative fines under Article 64 for infringements of the CRA, though reputational, contractual, and downstream obligations remain critical.

## Due diligence for commercial manufacturers integrating FOSS

When a commercial product bundles or depends on open-source code, the manufacturer carries full Annex I / Article 13 responsibility for the integrated product:

- Record exact version, source URL, license, commit/tag digest, and maintenance health for each bundled package.
- Check whether upstream has a security policy (`SECURITY.md` / `security.txt`) and predictable patching track record.
- Maintain a clear internal plan to patch, fork, replace, or isolate any abandoned critical dependency.
- Notify upstream maintainers when discovering a vulnerability in a consumed open-source component (Article 13(6)), so fixes benefit the wider ecosystem.

## Article 64 administrative penalty tiers (commercial manufacturers and operators)

Member States set effective, proportionate, and dissuasive penalties; Regulation (EU) 2024/2847 specifies three upper-bound administrative fine tiers (whichever amount is higher for undertakings):

- **Tier 1 — up to EUR 15,000,000 or 2.5% of worldwide annual turnover:** Non-compliance with **Annex I** essential cybersecurity requirements or core **Articles 13 and 14** manufacturer obligations (including vulnerability handling and reporting duties).
- **Tier 2 — up to EUR 10,000,000 or 2% of worldwide annual turnover:** Non-compliance with other listed obligations (such as importer, distributor, CE-marking, or technical documentation requirements).
- **Tier 3 — up to EUR 5,000,000 or 1% of worldwide annual turnover:** Supplying incorrect, incomplete, or misleading information to notified bodies or market surveillance authorities.

Use these tiers strictly to prioritize engineering remediation budgets and executive visibility — not as a substitute for legal risk analysis.

## Source trail

- Regulation (EU) 2024/2847, [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2024/2847/oj), Articles 13(6), 24, 64, and 71, checked 2026-12-30.
- European Commission, [Cyber Resilience Act policy page](https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act), checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
