# CRA role mapping and product classification

Use this checklist to record your organization's role and product classification under Regulation (EU) 2024/2847 before choosing a conformity assessment path. It is an engineering scoping worksheet, not a formal legal determination.

## Distinguish legal roles in the software supply chain

Document one explicit role per repository or release artifact:

- **Manufacturer (Article 13):** A natural or legal person that develops or manufactures a product with digital elements (or has one designed/manufactured) and markets it under its own name or trademark, whether for payment, monetization, or otherwise in the course of a commercial activity.
- **Open-source software steward (Article 24):** A legal person (other than a manufacturer) that has the purpose or objective of systematically providing sustained support for the development of specific free and open-source software products intended for commercial activities, and ensures the viability of those products.
- **Substantial modifier:** An entity that performs a substantial modification to an existing product (changing intended purpose or materially affecting cybersecurity characteristics) may assume manufacturer obligations for the modified product.
- **Importer / distributor:** Places or makes available on the EU market products developed by another manufacturer; subject to verification and notification duties rather than core design duties.
- **Non-commercial individual contributor:** Developing or contributing open-source code outside the course of a commercial activity is generally outside direct manufacturer obligations, though downstream commercial manufacturers integrating that code inherit due-diligence duties.

Never assume "MIT/Apache-2.0 licensed" automatically excludes a product. Record monetization model, support contracts, trademark usage, paid add-ons, and commercial hosting facts with dates.

## Screen product risk tiers (Annex III and Annex IV)

Record which tier applies and cite the exact annex category:

1. **Default products:** Products not listed in Annex III or Annex IV (majority of general-purpose commercial software and libraries). Typically eligible for internal control (self-assessment, Module A) once harmonised standards or common specifications are met.
2. **Important products — Class I (Annex III):** Examples include identity/access management tools, browsers, password managers, antivirus/endpoint security, VPNs, network management systems, SIEMs, boot managers, PKI/certificate authorities, and standalone routers/modems. Higher scrutiny; self-assessment is generally permitted only when applying applicable harmonised standards or common specifications in full.
3. **Important products — Class II (Annex III):** Examples include hypervisors and container runtime systems supporting virtualized execution, firewalls/IDS/IPS, and tamper-resistant microprocessors/microcontrollers. Third-party conformity assessment is generally required.
4. **Critical products (Annex IV):** Products subject to European cybersecurity certification schemes where mandated (e.g., certain smart-card hardware devices and hardware security modules).

## Evidence to keep on file

- Dated role-determination memo referencing distribution, licensing, and revenue facts.
- Exact Annex III / Annex IV screening table with `applies` / `does not apply` / `needs legal/product review` outcomes.
- Upstream dependency classification (identifying which consumed FOSS libraries carry critical exposure if compromised).
- Trigger list specifying what product changes invalidate the classification (e.g., adding hosted identity management, changing from non-commercial to paid enterprise edition, shipping a kernel/container runtime).

## Source trail

- Regulation (EU) 2024/2847, [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2024/2847/oj), Articles 3, 7, 8, 13, 18, 24, 32 and Annexes III–IV, checked 2026-12-30.

This pack is an engineering orientation aid, not legal advice.
