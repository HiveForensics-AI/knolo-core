# NIST AI RMF MEASURE function

Use this checklist to decide how a system's AI risks and trustworthiness will actually be measured, following the MEASURE function of the NIST AI Risk Management Framework (AI RMF 1.0, NIST AI 100-1, January 2023). MEASURE outcomes supply the evidence MANAGE acts on. It is an engineering orientation, not a compliance certification or a substitute for the framework text.

## The seven trustworthiness characteristics

The framework defines trustworthiness through seven characteristics: the system is valid and reliable; safe; secure and resilient; accountable and transparent; explainable and interpretable; privacy-enhanced; and fair, with harmful bias managed. MEASURE 2's subcategories walk through testing each of them. Tradeoffs between them (for example, accuracy versus transparency) are expected and should be weighed deliberately rather than left implicit.

## What the four MEASURE categories cover

- MEASURE 1: approaches and metrics for measurement of AI risks enumerated during the MAP function are selected for implementation, including their scope and the processes for tracking and benchmarking.
- MEASURE 2: test sets, metrics, and details about the tools used during test, evaluation, validation, and verification (TEVV) are documented and evaluated, including inter-rater reliability where humans judge outputs; a system is demonstrated to be valid and reliable, with limits of generalizability beyond training conditions documented.
- MEASURE 3: approaches, personnel, and documentation are in place to regularly identify and track existing, unanticipated, and emergent AI risks over time.
- MEASURE 4: measurement approaches for identifying AI risks are connected to deployment context(s) and users, with measurable user feedback collected, and mechanisms for capturing and responding to feedback from affected communities.

## Practices worth adopting verbatim

Write the test strategy before the system is built, and say what "correct" means for every metric. Record the test data, its provenance, and its representativeness for the deployment setting. Treat a system that passed tests only in the lab as unproven in production: document the conditions under which the results hold. Measure explainability and interpretability, not only accuracy, and keep evidence of who ran the test, with which tools, on what date. Plan for negative results: they are the input MANAGE needs.

## Source trail

- NIST AI RMF 1.0 (NIST AI 100-1, January 2023) core function MEASURE and its categories MEASURE 1 through 4, on the NIST AI Resource Center, [airc.nist.gov](https://airc.nist.gov/), checked 2026-12-28.
- NIST AI RMF Playbook, MEASURE sections including the trustworthiness characteristics, [airc.nist.gov/docs/AI_RMF_Playbook.pdf](https://airc.nist.gov/docs/AI_RMF_Playbook.pdf), checked 2026-12-28.

This pack paraphrases public framework material and does not reproduce it. The framework text prevails over this summary.
