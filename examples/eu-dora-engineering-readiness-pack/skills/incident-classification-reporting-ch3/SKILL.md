# DORA Chapter III: ICT-related incident classification and reporting (Articles 17–23)

Use this runbook to prepare incident-detection, triage, classification, and multi-stage regulatory reporting workflows under **DORA Chapter III (Articles 17–23)** and **Commission Delegated Regulation (EU) 2025/301** (RTS on content and time limits for major ICT-related incident reporting). It is an engineering orientation aid, not legal advice.

## 1. Incident logging and classification criteria (Articles 17–18)

Ensure incident pipelines capture structured fields required to classify an ICT-related incident (malicious or non-malicious) and identify whether it crosses **major** thresholds:

- Affected clients, financial counterparts, and transaction volume/count.
- Reputational impact indicators (public visibility, media/social coverage, regulatory complaints).
- Service downtime and recovery duration against affected critical or important functions (CIFs).
- Geographical spread across EU Member States.
- Data losses (availability, authenticity, integrity, confidentiality) and affected data classification.
- Criticality of the affected services and direct/indirect economic impact.

Also support optional **voluntary significant cyber threat notifications** (Article 19(2)) using separate routing metadata so SOC teams do not confuse threat alerts with major incidents.

## 2. Three-stage mandatory reporting clock (Article 19 & RTS 2025/301)

Automate SLA timers from two distinct anchor timestamps: **detection/awareness** and **classification as major**:

1. **Initial notification — within 4 hours of classification (max 24 hours from awareness):**
   - Trigger: incident classified as a major ICT-related incident.
   - Content: high-level baseline facts, affected services/CIFs, detection and classification timestamps, preliminary impact assessment, and contact point.
   - Rule: hard-gate both timers in your paging tool — the 4-hour post-classification deadline cannot be stretched past 24 hours from initial awareness/detection.
2. **Intermediate report — within 72 hours of initial notification:**
   - Trigger: clock starts upon submission of the initial notification.
   - Content: incident evolution, preliminary root-cause indicators, operational and financial impact updates, containment and mitigation steps taken.
   - Recovery update: submit an updated intermediate report **without undue delay** if regular activities are fully recovered before the final report.
3. **Final report — within 1 month of the intermediate report:**
   - Trigger: clock starts upon submission of the intermediate report (or latest updated intermediate report where applicable).
   - Content: definitive root-cause analysis, complete quantitative and qualitative impact figures, remediation/preventive actions with owners and target dates, and lessons learned.

## 3. Side-by-side timeline comparison: DORA vs NIS2 vs CRA

For groups subject to more than one EU digital framework, keep clocks distinct per reporting regime:

| Regime | Initial alert | Follow-up / intermediate | Final report | Primary authority channel |
| --- | --- | --- | --- | --- |
| **DORA (Art. 19 + RTS 2025/301)** | **4 h** from major classification (max **24 h** from awareness) | **72 h** from initial notification | **1 month** from intermediate report | Relevant financial competent authority |
| **NIS2 (Art. 23)** | **24 h** early warning from awareness | **72 h** incident notification | **1 month** final report (or progress report if ongoing) | CSIRT / national competent authority |
| **CRA (Art. 14)** | **24 h** early warning (actively exploited vuln / severe incident) | **72 h** notification | **14 days** after corrective measure (vuln) or **1 month** (severe incident) | ENISA Single Reporting Platform |

**Engineering safeguard:** Do not reuse a single 24-hour SLA template for DORA entities. A major ICT incident classified immediately starts a **4-hour** DORA clock — six times tighter than NIS2 or CRA early warnings.

## 4. Tabletop verification checklist

- Simulate a major payment/API outage occurring outside business hours (weekend/holiday) and measure actual time to classify, draft, approve, and submit the 4-hour initial notification.
- Pre-populate standardized reporting templates (contact IDs, LEI, entity codes, CIF names) so responders never waste minutes searching during an outage.
- Retain immutable audit logs of all classification decisions, including incidents evaluated and closed as **non-major** (with threshold evidence).
- Confirm whether payment-related operational/security incident obligations (formerly PSD2) are consolidated into the DORA flow for your entity.

## Source trail

- Regulation (EU) 2022/2554 (DORA), [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), Chapter III (Articles 17–23), checked 2026-12-30.
- Commission Delegated Regulation (EU) 2025/301 (RTS on major ICT-related incident reporting content and time limits), [EUR-Lex](https://eur-lex.europa.eu/eli/reg_del/2025/301/oj), checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
