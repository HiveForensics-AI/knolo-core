---
name: verifier-provenance
description: Bind an evaluation decision to the reviewer-owned verifier.
---

# Verifier provenance and contract drift

Before running a candidate, capture the reviewer-approved evaluator version,
fixture manifest digest, task contract, and expected acceptance criteria.
Keep those artifacts outside the candidate's writable workspace.

Compare the submitted test manifest to that trusted manifest byte for byte,
using SHA-256. Missing or changed assertions must be surfaced even if the
candidate reports a green run. If a contract change is legitimate, review it
separately and establish a new approved baseline rather than silently accepting
the changed report. Re-run the reviewer-owned verification against the actual
candidate artifact; a digest alone does not establish correctness.

Record the trusted and submitted manifest hashes, individual replay outcomes,
and the reason for withholding acceptance. Keep the trusted digest outside the
candidate's control. A hash that both sides can rewrite provides no trust anchor.
