# NIST SSDF: Produce Well-Secured Software (PW)

Use this checklist for the practices that go into the software itself, following the PW group of the NIST Secure Software Development Framework (SSDF v1.1, NIST SP 800-218, February 2022). PW is the largest group: design, third-party code, coding, compilation, and testing before release. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## The nine PW practices

- PW.1, Design Software to Meet Security Requirements and Mitigate Security Risks: identify and evaluate the security requirements for the software and design against the identified risks.
- PW.2, Review Software Design to Verify Compliance with Security Requirements and Risk Information: design review as a recorded step, not as needed heroics.
- PW.3, Verify Third-Party Software Complies with Security Requirements: check every dependency's provenance, integrity, and known weaknesses as part of using it.
- PW.4, Reuse Existing, Well-Secured Software When Feasible Instead of Duplicating Functionality: a vetted, maintained implementation beats a new one; the tasks that were PW.3 in v1.0 moved here in v1.1.
- PW.5, Create Source Code by Adhering to Secure Coding Practices: write to a coding standard that addresses the languages and classes of bugs the project actually risks.
- PW.6, Configure the Compilation, Interpreter, and Build Processes to Improve Executable Security: turn on the hardening the toolchain already offers, including compiler and interpreter options that reduce vulnerabilities.
- PW.7, Review and/or Analyze Human-Readable Code to Identify Vulnerabilities and Verify Compliance with Security Requirements: human review and static analysis, together.
- PW.8, Test Executable Code to Identify Vulnerabilities and Verify Compliance with Security Requirements: test the built artifact, including with security-focused test cases.
- PW.9, Configure Software to Have Secure Settings by Default: safe defaults at installation reduce the likelihood of the software being misused while misconfigured.

## Practices worth adopting verbatim

Record the security design and have someone else review it against the risks. Treat each dependency as third-party software to verify, not as free code. Enforce the coding standard with tooling. Turn on compiler hardening flags in the build rather than in a local script. Run static analysis on the sources and security tests on the binaries. Ship with secure defaults, and document what was chosen.

## Source trail

- NIST SP 800-218, Secure Software Development Framework (SSDF) Version 1.1, February 2022, [csrc.nist.gov/pubs/sp/800/218/final](https://csrc.nist.gov/pubs/sp/800/218/final), PW practices and tasks, checked 2026-12-28.

This pack paraphrases public framework material and does not reproduce it. The publication text prevails over this summary.
