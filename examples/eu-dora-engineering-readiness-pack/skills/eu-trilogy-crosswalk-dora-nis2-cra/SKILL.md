# EU Digital Compliance Trilogy Crosswalk: DORA vs NIS2 vs CRA

Use this decision matrix when an engineering organization operates across **DORA** (Regulation (EU) 2022/2554), **NIS2** (Directive (EU) 2022/2555), and the **Cyber Resilience Act — CRA** (Regulation (EU) 2024/2847). It is an engineering orientation aid, not legal advice. Always confirm entity scope and national transposing law with qualified counsel.

## 1. Core precedence rule: DORA as *lex specialis* to NIS2

Under **DORA Article 1(2)** and **NIS2 Article 4(1)–(2)**:

- Banking and financial market infrastructure sectors appear in NIS2 Annex I, **but** where a financial entity is covered by DORA's digital operational resilience rules, **DORA supersedes NIS2** as *lex specialis*.
- For those regulated entities, organizational ICT risk management, major incident reporting, resilience testing, and ICT third-party risk obligations follow **DORA** — not the equivalent national NIS2 transposition provisions.
- **Residual NIS2 exposure to check:**
  1. Non-financial group subsidiaries (for example, a separate cloud/SaaS, managed service, or digital infrastructure entity not licensed as a financial entity) may still sit directly under **NIS2**.
  2. National Member State transposing laws may preserve specific administrative registration or information-sharing hooks — verify local statutory text before decommissioning NIS2 tracking.

## 2. Product vs organization boundary: CRA alongside DORA/NIS2

Unlike DORA and NIS2 (which govern **entities** and their operational resilience), the **CRA** is a horizontal **product** regulation covering **products with digital elements** placed on the EU market:

- **Internal consumption only:** If a financial entity merely procures and operates third-party software/hardware internally, the **vendor/manufacturer** carries CRA obligations, while the financial entity manages vendor risk under **DORA Chapter V** (Register of Information + Article 30 clauses).
- **Commercial software distribution:** If a financial entity (or its tech subsidiary) develops and places standalone software, apps, SDKs, or hardware-software products on the EU market, **CRA applies to that product** independently of DORA status.
- **Dual-obligation scenario:** A SaaS/software vendor selling critical infrastructure software to both banks and industrial customers must track:
  - **CRA** obligations for its distributed software products (Annex I secure-by-default, SBOM, Article 14 ENISA reporting from `2026-09-11`, full compliance from `2027-12-11`).
  - **NIS2** obligations if the vendor itself qualifies as an essential/important entity (e.g., cloud/MSP/digital infrastructure under Annex I/II).
  - **DORA Chapter V flow-down obligations** imposed via Article 30 contracts (and potentially direct ESA oversight if designated as a **CTPP** under Article 31).

## 3. Side-by-side matrix across the EU trilogy

| Dimension | DORA (Reg. 2022/2554) | NIS2 (Dir. 2022/2555) | CRA (Reg. 2024/2847) |
| --- | --- | --- | --- |
| **Regulatory target** | Financial entities & CTPPs (organization + oversight) | Essential & Important entities across 18 sectors (organization) | Products with digital elements placed on EU market (product) |
| **Legal instrument** | Directly applicable EU Regulation | EU Directive (national transpositions apply) | Directly applicable EU Regulation |
| **Key compliance date** | Full application **2025-01-17** | Transposition deadline **2024-10-17** | Art. 14 reporting **2026-09-11**; full **2027-12-11** |
| **Initial incident/vuln report** | **4 h** from major classification (max 24 h from awareness) | **24 h** early warning from awareness | **24 h** early warning (actively exploited vuln / severe incident) |
| **Intermediate / final report** | **72 h** intermediate; **1 month** final | **72 h** notification; **1 month** final | **72 h** notification; **14 d** (vuln) / **1 month** (incident) final |
| **Supply-chain artifact** | RoI (**ITS 2024/2956**) + Art. 30 clauses | Supplier risk checks (Art. 21(2)(d)) | Machine-readable **SBOM** + Annex VII tech file |
| **Advanced testing** | Annual program + **3-year TLPT** (designated entities) | Risk-based testing & audits (Art. 21(2)(f)) | Security updates, CVD & conformity assessment |

## 4. Practical dual-scope architecture tip

Build one shared **security evidence graph** and project views for each regime instead of maintaining three siloed spreadsheets:

1. **Asset & dependency truth:** Tie internal services/CIFs (DORA), network/info systems (NIS2), and shipped digital products/SBOMs (CRA) to one CMDB/repository inventory.
2. **Unified incident dispatcher:** Ingest one canonical incident record and spawn regime-specific SLA timers (`4h` DORA, `24h` NIS2/CRA) plus the right submission payload and regulator endpoint.
3. **Contract-to-control mapping:** Link vendor contracts once to DORA Art. 30 clauses, RoI `xBRL-CSV` rows, and NIS2 Art. 21(2)(d) supplier criteria; ingest upstream vendor SBOMs/CVEs into both CRA release gates and DORA ICT risk monitoring.

## Source trail

- Regulation (EU) 2022/2554 (DORA), [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), Art. 1(2) and Chapters II–V, checked 2026-12-30.
- Directive (EU) 2022/2555 (NIS2), [EUR-Lex](https://eur-lex.europa.eu/eli/dir/2022/2555/oj), Art. 4(1)–(2), Art. 21, Art. 23, checked 2026-12-30.
- Regulation (EU) 2024/2847 (CRA), [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/2847/oj), Art. 13, Art. 14, Art. 71, checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
