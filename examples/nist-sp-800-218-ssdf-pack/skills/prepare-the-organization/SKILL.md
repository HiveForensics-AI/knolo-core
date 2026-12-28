# NIST SSDF: Prepare the Organization (PO)

Use this checklist to set the organizational groundwork for secure software development as the PO group of the NIST Secure Software Development Framework (SSDF v1.1, NIST SP 800-218, February 2022) defines it. PO practices are about people, process, and tooling at the organization level, not about any single repository. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## The five PO practices

- PO.1, Define Security Requirements for Software Development: keep security requirements for development known at all times so they are taken into account throughout the SDLC, gathering them once from internal sources (policies, business objectives, risk management strategy) and external sources (applicable laws and regulations) and sharing them instead of duplicating effort. PO.1.1 asks in particular that requirements for the development infrastructure and processes themselves be identified, documented, and maintained — including for open-source and other third-party components.
- PO.2, Implement Roles and Responsibilities: ensure that everyone inside and outside the organization involved in the SDLC is prepared to perform secure software development, with defined ownership.
- PO.3, Implement Supporting Toolchains: use automation to reduce human effort and improve the accuracy, reproducibility, usability, and comprehensiveness of security checks throughout the SDLC.
- PO.4, Define and Use Criteria for Software Security Checks: help ensure software meets expectations by defining criteria the checks apply, so "secure enough" is a recorded decision rather than a feeling.
- PO.5, Implement and Maintain Secure Environments for Software Development: keep the environments for development, build, test, and release secured and separated, so toolchain and build integrity does not depend on trust in individual endpoints.

## Practices worth adopting verbatim

Write the security requirements down, including the ones for your pipelines. Name the owner for each security step. Automate the checks that humans will skip. Record what a security check must confirm before it counts. Treat build and release environments as production systems, because they produce what ships.

## Source trail

- NIST SP 800-218, Secure Software Development Framework (SSDF) Version 1.1, February 2022, [csrc.nist.gov/pubs/sp/800/218/final](https://csrc.nist.gov/pubs/sp/800/218/final), PO practices and tasks, checked 2026-12-28.

This pack paraphrases public framework material and does not reproduce it. The publication text prevails over this summary.
