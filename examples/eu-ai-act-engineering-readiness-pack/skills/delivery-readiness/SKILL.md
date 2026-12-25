# AI Act engineering delivery-readiness map

Use this checklist to turn an EU AI Act review into an engineering work plan. It is a scoping aid, not a legal classification or compliance opinion. The accountable organization should validate its role, intended purpose, exceptions, territorial scope, and current law with qualified counsel and the competent authority where appropriate.

## Start with a system inventory

For each AI-enabled feature, record: product and version; intended purpose and foreseeable use; where it is offered or used; model and system providers; deployer/operator; integrators and other value-chain parties; affected people; data inputs/outputs; human decision points; external APIs and subprocessors; release owner; and evidence location. Preserve the source and date for each assertion. Do not infer a statutory role from a team's job title or the fact it calls a model API.

## Identify the applicable track

1. Screen the documented intended purpose against the prohibited-practice provisions before ordinary release review. Escalate any plausible match; do not try to engineer around a prohibition based on this checklist.
2. Determine whether the system is high-risk under the current consolidated text, including its use in an Annex III area or its relationship to an Annex I regulated product. Record the exact provision and facts relied on. A domain keyword alone is not a classification.
3. Separately assess whether the product is a general-purpose AI model provider, a downstream provider integrating such a model, a deployer, or more than one role. The Act's model-provider obligations are not interchangeable with system-provider/deployer duties.
4. Identify transparency and human-information duties that may apply even when the system is not high-risk. Keep them separate from high-risk conformity work.
5. Mark unresolved facts as `needs legal/product review`; never silently assume an exclusion or exemption.

## Turn the review into a release gate

Create a control matrix with: legal trigger and current citation; accountable owner; software/process control; test or review method; evidence artifact; retention/location; exception path; reviewer; and review date. Gate production release on resolved classification, named accountable owners, tested controls, an incident/escalation path, and a dated sign-off. Re-open the gate when intended purpose, model, data, user population, autonomy, integration, or applicable law changes.

## Current timeline snapshot

The European Commission's AI Act page, checked 2026-12-20, says the Act entered into force on 2024-08-01 and became generally applicable on 2026-08-02, with staged exceptions. It lists AI-literacy obligations and the first eight prohibited practices from 2025-02-02; the AI Omnibus added a prohibition on AI systems generating non-consensual sexually explicit/intimate or child sexual abuse material. Confirm that prohibition's exact application date in the Official Journal text before relying on it. GPAI/governance obligations became applicable from 2025-08-02. The Commission lists Annex III high-risk use cases from 2027-12-02 and Annex I product-embedded high-risk systems from 2028-08-02. The same page says Regulation (EU) 2026/1744 entered into force on 2026-07-27 and describes the revised transition dates. Treat these as an orientation, not a substitute for checking the consolidated legal text, provisions, transitional rules, and later amendments for the particular system.

## Source trail

- European Commission, [AI Act policy page](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai), timeline and implementation status, checked 2026-12-20.
- Regulation (EU) 2024/1689, [current consolidated text on EUR-Lex (version 2026-07-27)](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02024R1689-20260727), especially Articles 2–6, 16–27, 50, 99 and Annexes I and III.
- AI Omnibus Regulation, [Official Journal L 2026/1744](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L_202601744), linked by the Commission page.

This pack paraphrases public legal materials and does not reproduce them. It is not legal advice. The regulation and authoritative amendments prevail over this summary.
