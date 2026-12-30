# DORA Chapter II: ICT risk management framework (Articles 5–16)

Use this checklist to structure engineering controls and audit evidence for **Chapter II (Articles 5–16)** of the EU Digital Operational Resilience Act (**Regulation (EU) 2022/2554 — DORA**, applicable since **17 January 2025**). It is an engineering orientation aid, not legal advice or a regulatory compliance determination.

## 1. Confirm applicability track: full (Art. 5–15) vs simplified (Art. 16)

Before building control evidence, classify each regulated legal entity:

- **Full ICT risk management regime (Articles 5–15):** Default track for credit institutions, payment and e-money institutions (non-exempt), investment firms (non-SNI), CCPs, CSDs, trading venues, insurers/reinsurers, crypto-asset service providers (CASPs), and other Article 2(1) financial entities.
- **Simplified ICT risk management framework (Article 16):** Closed list only — small and non-interconnected investment firms (SNIs), exempted payment/e-money institutions, certain CRD-exempted credit institutions, and small IORPs. Still requires a documented ICT risk framework, continuous monitoring, business continuity planning, and testing, proportional to size and risk profile.
- **Microenterprise exemptions:** Confirm specific carve-outs (for example, Article 6(6) internal review cadence / Article 6(10) control officer) rather than assuming blanket exemptions.

Record the entity classification, supervising competent authority, and review date in a versioned register.

## 2. Governance and accountability (Article 5)

Verify that engineering artefacts tie back to management-body oversight:

- Management body approves and periodically reviews the ICT risk management framework and digital operational resilience strategy.
- Named role owns ICT risk control function (independent of operational IT delivery) and reports directly to the management body.
- Annual ICT security training completion records cover both staff and senior management.
- Budget and staffing plans explicitly address ICT resilience tooling, disaster recovery, and third-party oversight.

## 3. Core engineering control domains (Articles 6–15)

Map technical controls and reproducible evidence artifacts to each Chapter II obligation:

| Article | Engineering domain | Minimum evidence artifacts |
| --- | --- | --- |
| Art. 6 | ICT risk management framework | Versioned policy, annual review sign-off, internal audit report, risk register with residual scores |
| Art. 7 | ICT systems, protocols, and tools | Architecture diagrams, EOL/patching inventory, capacity baselines, resilience design standards |
| Art. 8 | Identification | Automated asset/CMDB discovery, classification of **critical or important functions (CIFs)**, dependency graph of internal systems and ICT third parties |
| Art. 9 | Protection and prevention | MFA/IAM least-privilege configs, encryption at rest/in transit key policy, network segmentation, change-management CI/CD logs |
| Art. 10 | Detection | Centralized SIEM/telemetry ingestion, alerting thresholds, anomaly detection playbooks, log retention verification |
| Art. 11 | Response and recovery | ICT Business Continuity Policy (BCP), RTO/RPO targets per CIF, immutable/air-gapped backups, failover drill reports |
| Art. 12 | Backup policies and restoration | Backup schedules, restoration test transcripts with measured recovery times, logical/physical separation proof |
| Art. 13 | Learning and evolving | Post-incident root-cause analyses, threat-intelligence ingestion logs, updated control baselines |
| Art. 14 | Communication | Crisis communication plans (internal, regulator, clients, media) and responsible spokesperson matrix |
| Art. 15 | Harmonisation via RTS | Alignment check against applicable Regulatory Technical Standards on ICT risk management tools, methods, and policies |

## 4. Operational readiness gates

- Re-run asset and CIF dependency mapping whenever a major release, cloud migration, or new critical vendor is introduced.
- Keep backup restoration evidence tied to timestamps and objective RTO/RPO pass/fail results — paper plans without executed drills are a common audit finding.
- Log every framework deviation or accepted residual risk with owner, rationale, compensating control, and expiry date.

## Source trail

- Regulation (EU) 2022/2554 (DORA), [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), Chapter II (Articles 5–16), checked 2026-12-30.
- European Supervisory Authorities (EBA, EIOPA, ESMA) joint DORA implementation resources, checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
