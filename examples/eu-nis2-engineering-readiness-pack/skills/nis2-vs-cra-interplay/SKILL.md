---
name: nis2-vs-cra-interplay
description: Crosswalk comparing EU NIS2 (Directive (EU) 2022/2555) and EU CRA (Regulation (EU) 2024/2847) triggers, reporting clocks, recipients, and engineering evidence for dual-scope teams.
metadata:
  tags:
    - eu-nis2
    - eu-cra
    - crosswalk
    - incident-reporting
    - vulnerability-reporting
---

# NIS2 vs. EU CRA Engineering Crosswalk

Many European software, cloud, SaaS, MSP/MSSP, and connected-product engineering teams sit inside **both** **NIS2 (Directive (EU) 2022/2555)** and the **EU Cyber Resilience Act (CRA, Regulation (EU) 2024/2847)**. This crosswalk highlights where obligations differ so incidents do not miss a reporting clock. Not legal advice.

## Side-by-side comparison

| Dimension | NIS2 (`Directive (EU) 2022/2555`) | EU CRA (`Regulation (EU) 2024/2847`) |
| --- | --- | --- |
| **Legal instrument** | Directive (transposed into Member State law; deadline `2024-10-17`) | Directly applicable Regulation (`2026-09-11` Art. 14 reporting; `2027-12-11` full application) |
| **Primary focus** | **Entities** delivering critical/essential/important services and their operational infrastructure | **Products with digital elements** placed on the EU market (hardware, software, connected devices) |
| **Reporting trigger (Art. 23 vs Art. 14)** | **Significant incident** causing/capable of causing severe operational disruption, financial loss, or considerable damage | **Actively exploited vulnerability** in a product, **or** **severe incident** having an impact on the security of the product |
| **Early warning** | `<= 24 hours` from becoming aware | `<= 24 hours` from becoming aware |
| **Notification** | `<= 72 hours` from becoming aware | `<= 72 hours` from becoming aware |
| **Final report** | `<= 1 month` after the **72-hour notification** | `<= 14 days` after corrective/mitigating measure (exploited vuln) or `<= 1 month` after notification (severe incident) |
| **Reporting channel** | National CSIRT or competent authority | Single Reporting Platform (ENISA) notifying designated CSIRT/ENISA |
| **Supply-chain / SBOM focus** | Vendor/supplier risk controls (Art. 21(2)(d)) | Machine-readable SBOM (top-level deps minimum) and Annex I essential cybersecurity requirements |
| **Maximum fine floor / cap** | Essential: `>= EUR 10M` or `2%`; Important: `>= EUR 7M` or `1.4%` | Up to `EUR 15M` / `2.5%` (essential reqs) or `EUR 10M` / `2%` (other obligations); Art. 64(10) steward exemption |

## Unified triage rules for dual-scope engineering teams

1. Maintain **one** incident intake ticket that tags three independent boolean flags at triage: `nis2_significant_incident`, `cra_actively_exploited_vuln_or_severe_product_incident`, and `gdpr_personal_data_breach`.
2. Start the **earliest UTC awareness clock** independently for each triggered regime; never assume a national NIS2 submission automatically satisfies the CRA Single Reporting Platform submission (or vice versa).
3. Reuse shared technical evidence packs (SBOM, root-cause timeline, affected versions, patch commit/advisory, IoCs) across both reporting streams while tailoring redaction and recipient notices per regime.

## Companion pack

- See `examples/eu-cra-engineering-readiness-pack/` for the EU CRA-focused skills, pin, and receipt verification workflow.

## Official sources (checked `2026-12-30`)

- Directive (EU) 2022/2555 (EUR-Lex): `https://eur-lex.europa.eu/eli/dir/2022/2555/oj`
- Regulation (EU) 2024/2847 (EUR-Lex): `https://eur-lex.europa.eu/eli/reg/2024/2847/oj`
