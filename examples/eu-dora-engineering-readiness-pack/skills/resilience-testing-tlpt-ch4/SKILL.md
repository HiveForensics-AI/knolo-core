# DORA Chapter IV: Digital operational resilience testing & TLPT (Articles 24–27)

Use this checklist to plan annual baseline testing and 3-year Threat-Led Penetration Testing (TLPT) programs under **DORA Chapter IV (Articles 24–27)**. It is an engineering orientation aid, not legal advice.

## 1. Risk-based annual testing program (Articles 24–25)

All financial entities (with proportionality for microenterprises and Article 16 entities) must maintain an annual digital operational resilience testing program:

- **Scope:** Cover all ICT systems and applications supporting **critical or important functions (CIFs)** — minimum **yearly** appropriate tests.
- **Test catalog (Article 25(1)):** Select appropriate methods such as vulnerability assessments and scans, open-source analyses, network security assessments, gap analyses, physical security reviews, questionnaires/software solution analyses, source-code reviews where feasible, scenario-based tests, compatibility tests, performance tests, end-to-end tests, and penetration testing.
- **Independence:** Separate testers (internal independent team or qualified external party) from the engineering teams that built or operate the tested system.
- **Remediation loop:** Track every identified weakness, vulnerability, or control gap to closure in issue tracking with severity rating, owner, target fix date, and re-test verification evidence.

## 2. Threat-Led Penetration Testing — TLPT (Articles 26–27)

Only financial entities designated by their competent authority (based on systemic impact, digital maturity, and criticality criteria) must run **TLPT**:

- **Cadence:** Execute TLPT **at least every 3 years** (competent authorities may shorten or lengthen frequency depending on risk profile).
- **Live production target:** Test **live production systems** supporting critical or important functions — staging-only exercises do not satisfy Article 26.
- **External & internal testers (Article 27):** Verify tester accreditation, professional indemnity insurance, technical track record, risk-management safeguards, and absence of conflicts of interest. Internal testers may only be used where expressly permitted by the competent authority and at least every third test uses external testers.
- **Multi-party coordination:** Coordinate scope agreements, safety kill-switches, and blue-team notification rules with critical ICT third-party service providers (pooled TLPT where a provider serves multiple financial entities and standalone tests are impractical or risky).
- **Attestation:** Archive the summary report, remediation plan, and competent-authority attestation confirming the TLPT met statutory criteria.

## 3. Safe production red-teaming guardrails

Before executing any TLPT or aggressive penetration test against live systems:

1. Maintain written rules of engagement (RoE), explicit out-of-scope destructive actions, and emergency abort contacts.
2. Snapshot baseline telemetry and confirm rollback/failover drills passed prior to the test window.
3. Log tester source IPs/identities separately from real adversary alerts so SOC escalation workflows can be measured honestly without triggering spurious regulatory incident reports.
4. Feed discovered TTPs directly into detection-engineering rules (Article 10) and annual training exercises.

## 4. Evidence artifacts to retain

- Annual testing calendar mapped to every CIF and supporting ICT system.
- Scan/pen-test executive summaries, raw finding logs, and closed re-test tickets.
- For TLPT-scoped entities: threat intelligence report, red-team test plan, signed RoE, pooled-test agreements with third-party providers (if applicable), final remediation roadmap, and supervisory attestation.

## Source trail

- Regulation (EU) 2022/2554 (DORA), [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), Chapter IV (Articles 24–27), checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
