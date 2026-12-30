# DORA Chapter V: ICT third-party risk & Register of Information (Articles 28–44)

Use this checklist to structure vendor governance, **Register of Information (RoI)** data pipelines, mandatory **Article 30** contract clauses, and **Critical ICT Third-Party Provider (CTPP)** readiness under **DORA Chapter V (Articles 28–44)** and **Commission Implementing Regulation (EU) 2024/2956**. It is an engineering orientation aid, not legal advice.

## 1. General principles & concentration risk (Articles 28–29)

- Inventory every contractual arrangement for ICT services — including SaaS, IaaS/cloud, data feeds, managed security, and intra-group ICT providers.
- Flag which arrangements support **critical or important functions (CIFs)** — heightened diligence, exit planning, and contractual requirements apply.
- Assess **concentration risk** (Article 29): single-provider dependency, shared cloud-region single points of failure, and non-substitutable proprietary platforms.
- Verify pre-contractual risk assessments cover subcontractor chains, data-processing regions, incident notification SLAs, and exit feasibility.

## 2. Register of Information — ITS (EU) 2024/2956 (Article 28(3))

Maintain the **Register of Information (RoI)** as structured, versioned, machine-readable data aligned to **Commission Implementing Regulation (EU) 2024/2956** standard templates (commonly submitted in `xBRL-CSV` to national competent authorities):

- **Entity & group scope:** Legal Entity Identifiers (LEIs) of the financial entity, parent/subsidiaries, and branches covered.
- **Contract metadata:** Unique contract reference numbers, start/end dates, notice periods, governing law, annual spend, and currency.
- **Provider & supply chain:** Provider LEI (or approved identifier for non-EU providers where LEI is absent), country of headquarters, parent undertaking, and ranked ICT subcontractor chain supporting CIFs.
- **Function & data mapping:** Link each contract to exact CIFs, service type categories, data-storage/processing country codes, substitutability assessment, and last/next audit dates.
- **Validation CI:** Run schema, foreign-key, LEI format, and date-consistency checks before every regulatory submission — orphan contract references and missing CIF tags are frequent rejection triggers.

## 3. Mandatory Article 30 contractual provisions

Verify every ICT third-party contract includes written clauses covering:

**All ICT service contracts (Article 30(2)):**
- Clear and complete service description, including conditions for subcontracting.
- Locations (regions/countries) where ICT services are provided and where data is processed and stored, plus advance-notice requirement before changing locations.
- Availability, authenticity, integrity, and confidentiality guarantees (including personal data protection).
- Access, recovery, and return provisions in an easily accessible format on provider insolvency, resolution, or contract termination.
- Service level descriptions (SLAs) with quantitative and qualitative targets and updates.
- Provider obligation to provide assistance at no extra cost (or pre-agreed cost) during ICT incidents, and full cooperation with competent authorities.
- Termination rights and minimum notice periods aligned to supervisory expectations.
- Conditions for participation in security awareness programs and digital operational resilience training.

**Additional clauses for CIF-supporting ICT services (Article 30(3)):**
- Unrestricted rights of access, inspection, and audit for the financial entity, appointed third parties, and competent authorities (plus pooled audit terms where allowed).
- Specific exit strategies with mandatory transition periods to migrate services without disrupting regulatory compliance or client continuity.
- Enhanced SLA targets, continuous performance monitoring, and right to request corrective measures.
- Subcontracting approval/notification rights and flow-down risk oversight for material subcontractors.
- Mandatory participation in the financial entity's **TLPT** exercises where requested under Article 26.

## 4. Critical ICT Third-Party Providers (Articles 31–44)

Track whether any vendor supporting your CIFs is designated as a **Critical ICT Third-Party Service Provider (CTPP)** by the European Supervisory Authorities (ESAs) under the **Joint Oversight Framework** (Lead Overseer):

- Verify EU subsidiary requirement for non-EU designated CTPPs (Article 31(12)).
- Monitor Lead Overseer recommendations issued to CTPPs and assess downstream contract/architecture adjustments.
- Retain contingency switchover playbooks in case a competent authority temporarily suspends or requires termination of a non-compliant CTPP relationship (Article 42).

## Source trail

- Regulation (EU) 2022/2554 (DORA), [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), Chapter V (Articles 28–44), checked 2026-12-30.
- Commission Implementing Regulation (EU) 2024/2956 (ITS on Register of Information standard templates), [EUR-Lex](https://eur-lex.europa.eu/eli/reg_impl/2024/2956/oj), checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
