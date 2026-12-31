# NIST SSDF: Protect the Software (PS)

Use this checklist to keep code, builds, and releases from being tampered with, following the PS group of the NIST Secure Software Development Framework (SSDF v1.1, NIST SP 800-218, February 2022). PS is about the integrity of everything between a source change and a shipped release. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## The three PS practices

- PS.1, Protect All Forms of Code from Unauthorized Access and Tampering: help prevent unauthorized changes to code, both inadvertent and intentional, that could circumvent or weaken the intended security. Access control, review, and protected branches are the mechanisms, not the goal.
- PS.2, Provide a Mechanism for Verifying Software Release Integrity: help acquirers ensure that the software they acquire is legitimate and has not been tampered with. Digital signatures over release artifacts and recorded hashes are the usual implementation.
- PS.3, Archive and Protect Each Software Release: preserve the artifacts, sources, and metadata of each release so that later vulnerabilities can be identified, analyzed, and eliminated in the exact bytes that shipped, and so releases remain reproducible for the window they are supported.

## Practices worth adopting verbatim

Every change to a protected branch goes through review by someone other than the author. Releases are signed, and the signature is verified by consumers, not just produced. Each release keeps its exact source, build inputs, and metadata archived. None of this is novel; the SSDF's point is that omitting any one of them is how supply-chain incidents start.

## Source trail

- NIST SP 800-218, Secure Software Development Framework (SSDF) Version 1.1, February 2022, [csrc.nist.gov/pubs/sp/800/218/final](https://csrc.nist.gov/pubs/sp/800/218/final), PS practices and tasks, checked 2026-12-28.

This pack paraphrases public framework material and does not reproduce it. The publication text prevails over this summary.
