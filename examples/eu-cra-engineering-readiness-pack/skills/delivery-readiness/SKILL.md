# EU Cyber Resilience Act (CRA) engineering delivery-readiness map

Use this checklist to turn an EU Cyber Resilience Act (Regulation (EU) 2024/2847) review into an actionable engineering work plan. It is an orientation checklist, not a legal classification, conformity certificate, or legal advice. Always validate roles, exemptions, Annex classifications, and current Official Journal text with qualified counsel and competent authorities where appropriate.

## Start with a product-with-digital-elements inventory

For each software, firmware, or hardware product placed on or made available in the EU market, record:

- Product name, version, release channel, and whether it contains remote data processing solutions essential to its function.
- Intended purpose, foreseeable use, and defined support period (with end-of-support notification trigger).
- Commercial distribution status (monetized, dual-licensed, commercial SaaS wrapper, or non-commercial free and open-source software).
- Upstream dependencies, including open-source packages, binary blobs, build toolchains, and third-party SDKs.
- Accountable release owner, security contact (CVD / `security.txt`), and evidence repository location.
- Source URL and verification date for each compliance assumption.

Do not infer an exclusion or commercial status from a repository license alone. Mark unresolved scope questions as `needs legal/product review`.

## Identify the applicable compliance track

1. Determine whether the product falls outside the CRA (for example, pure non-commercial open-source development outside the course of a commercial activity, or products covered by sector-specific lex specialis frameworks such as certain medical devices or motor vehicles). Record the specific exclusion basis rather than assuming one.
2. Distinguish your legal role: manufacturer, importer, distributor, authorized representative, or **open-source software steward** (Article 24).
3. Classify the product's risk tier: default product with digital elements, Important product (Annex III Class I or Class II), or Critical product (Annex IV). Higher tiers carry stricter conformity assessment routes.
4. Separate **Article 14 vulnerability/incident reporting** readiness (already applicable to commercial manufacturers as of `2026-09-11`) from **full Annex I, SBOM, technical documentation, and CE-marking** obligations (applicable `2027-12-11`).

## Build a release-gate control matrix

Track every requirement in a versioned matrix containing:

- CRA article / annex citation and summary obligation.
- Accountable engineering or security owner.
- Implemented technical or process control.
- Verification method (automated CI check, SBOM diff, tabletop drill, signed build artifact).
- Evidence artifact path and retention schedule.
- Reviewer, approval date, and re-evaluation trigger (major release, new network-facing feature, critical dependency change, or supply-chain incident).

Re-open the release gate whenever distribution model, commercial monetization, intended purpose, target market, or upstream critical components change.

## Phased application timeline snapshot

Checked 2026-12-30 against European Commission and EUR-Lex public materials for Regulation (EU) 2024/2847:

- **2024-12-10:** Regulation entered into force (20 days after Official Journal publication on 2024-11-20).
- **2026-06-11:** Notification rules for conformity assessment bodies entered application (Chapter IV).
- **2026-09-11:** Mandatory **Article 14** reporting obligations for actively exploited vulnerabilities and severe incidents became live for commercial manufacturers (via the ENISA Single Reporting Platform). Official Commission guidance clarifies that open-source software stewards are not subject to the 2026 reporting rollout.
- **2027-12-11:** Full application under **Article 71(2)** — essential cybersecurity requirements (Annex I), SBOM duties, technical documentation, CE marking, and **Article 24(3)** reporting duties for open-source software stewards take effect.

Treat this snapshot as orientation only; verify delegated/implementing acts, harmonised standards (CEN/CENELEC/ETSI), and Commission FAQ updates for your specific product.

## Source trail

- Regulation (EU) 2024/2847 (Cyber Resilience Act), [EUR-Lex Official Journal text](https://eur-lex.europa.eu/eli/reg/2024/2847/oj), checked 2026-12-30, especially Articles 13, 14, 24, 64, 71 and Annexes I, III, and IV.
- European Commission, [Cyber Resilience Act policy page](https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act), checked 2026-12-30.

This pack paraphrases public regulatory materials and does not reproduce official legal text. It is not legal advice.
