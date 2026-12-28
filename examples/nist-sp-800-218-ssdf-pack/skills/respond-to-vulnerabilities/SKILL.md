# NIST SSDF: Respond to Vulnerabilities (RV)

Use this checklist for what happens after a vulnerability is suspected or reported, following the RV group of the NIST Secure Software Development Framework (SSDF v1.1, NIST SP 800-218, February 2022). RV is the feedback loop that makes the rest of the framework improve. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## The three RV practices

- RV.1, Identify and Confirm Vulnerabilities on an Ongoing Basis: help ensure vulnerabilities are found quickly, through monitoring and sources outside your own testing, so they can be remediated more quickly.
- RV.2, Assess, Prioritize, and Remediate Vulnerabilities: help ensure that vulnerabilities are remediated in accordance with risk, reducing the window of opportunity for attackers; triage by severity and exposure, then fix and verify the fix.
- RV.3, Analyze Vulnerabilities to Identify Their Root Causes: help reduce the frequency of vulnerabilities in the future by finding why each one was possible — process, tooling, or code — and feeding that back into PO and PW.

## Practices worth adopting verbatim

Subscribe to advisories for every dependency in use and triage them at a defined cadence. Record the severity assessment, not just the patch. After each remediation, ask which other code shares the same root cause. Keep a written answer for "when would we have caught this earlier," and change one gate per answer.

## Source trail

- NIST SP 800-218, Secure Software Development Framework (SSDF) Version 1.1, February 2022, [csrc.nist.gov/pubs/sp/800/218/final](https://csrc.nist.gov/pubs/sp/800/218/final), RV practices and tasks, checked 2026-12-28.

This pack paraphrases public framework material and does not reproduce it. The publication text prevails over this summary.
