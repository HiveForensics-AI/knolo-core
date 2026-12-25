# High-risk AI system engineering evidence checklist

Apply only after a qualified review determines the relevant system and obligations. A checklist pass does not establish legal conformity. Requirements, responsible actors, exemptions, standards, and transition rules depend on the applicable consolidated law and system facts.

## Build evidence around the obligation

For each applicable duty, record legal basis, responsible actor, implementation, verification, evidence, retention, and approver. Typical engineering evidence areas to evaluate against the exact current provisions include:

- A lifecycle risk-management process with hazards, affected groups, mitigations, residual risk, and change-triggered review.
- Data governance and data-quality controls appropriate to the intended purpose; document provenance, representativeness assumptions, known gaps, and mitigation decisions.
- Technical documentation and versioned system records sufficient for the responsible organization to explain the system, its intended purpose, limits, and performance.
- Automatic event logging and traceability designed to support the applicable duties, privacy constraints, and retention rules.
- User/deployer instructions that communicate capabilities, limits, expected use, and relevant oversight actions.
- Effective human-oversight mechanisms tested in the actual workflow, including escalation, override, and fallback behavior where required.
- Accuracy, robustness, and cybersecurity testing proportionate to intended purpose and reasonably foreseeable misuse; preserve test conditions and results.
- Quality-management, conformity-assessment, registration, and post-market monitoring activities when the relevant provisions assign them to the organization.

## Test and release controls

Use representative and adverse cases; evaluate subgroup impacts where relevant and lawful; test failure handling, monitoring, security boundaries, model/version drift, and rollback. Record reproducible test fixtures, dates, owners, thresholds, exceptions, and remediation. A passing technical test is only evidence for the control it actually measures, not a legal conclusion.

## Timeline caution

The European Commission's page (checked 2026-12-20) lists 2027-12-02 for specified Annex III high-risk use cases and 2028-08-02 for Annex I high-risk systems embedded in regulated products, following the AI Omnibus. Do not apply either date to every system or treat it as a blanket grace period. Check the exact transitional clause and current consolidated text for the system.

## Sources

- Regulation (EU) 2024/1689, including Articles 9–17 and the relevant high-risk classification and conformity provisions, as amended; use the [EUR-Lex consolidated text available 2026-07-27](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02024R1689-20260727).
- [European Commission AI Act implementation page](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai), timeline and implementation guidance, checked 2026-12-20.
- [AI Omnibus Regulation, OJ L 2026/1744](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L_202601744).

This is a non-exhaustive engineering evidence map, not legal advice. The controlling text and authoritative guidance take precedence.
