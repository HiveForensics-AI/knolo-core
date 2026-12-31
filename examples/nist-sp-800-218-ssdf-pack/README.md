# NIST SP 800-218 SSDF Pack

An original Apache-2.0 Knowledge Pack for engineering teams that apply the NIST Secure Software Development Framework (SSDF v1.1, NIST SP 800-218, February 2022). Four focused skills cover the four practice groups — Prepare the Organization (PO), Protect the Software (PS), Produce Well-Secured Software (PW), and Respond to Vulnerabilities (RV) — including all 20 practices, from defining security requirements to analyzing the root causes of shipped vulnerabilities.

The pack is an engineering orientation, not a compliance certification, an audit opinion, or a substitute for the publication. It uses original paraphrase and links to the public NIST publication. Sources checked 2026-12-28 are the final SP 800-218 on csrc.nist.gov; the publication text prevails over this summary.

No secrets, private data, hosted vector database, model calls, or remote query service are used. The build and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `a305aff4de92d4e5ec189d6906ee3f45803a7b647e36f8a1263dd299aa6b12ab`
- `stateRoot`: `sha256-c3d847c0d0f2ad91144df6295df3901b21634a427ef2489e53032541b3afc4e5`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these two values from `pins.json`; `verify.mjs` checks that README and image pins agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-sp-800-218-ssdf-pack/build.mjs
node examples/nist-sp-800-218-ssdf-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report. The verification script starts the real local `@knolo/mcp` stdio server with the pinned image, runs `knolo_search`, exports the server-written audit receipt with `knolo receipt export --config`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that changing the bundle's image digest is rejected as an integrity mismatch. It checks that the live receipt and verification report match the pinned image. No query is fabricated or sent to a hosted service. Fresh receipt and report files are written only under an OS temporary directory, so CI does not rewrite the checkout. The fixed `verification/search.*` files are a sample receipt and reports from one successful run; the verifier does not update them. A receipt proves integrity/replay against the pin, not the correctness of any framework statement.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nist-sp-800-218-ssdf-pack/verification/search.receipt.json \
  --pack examples/nist-sp-800-218-ssdf-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nist-sp-800-218-ssdf-pack/verification/search.receipt.json \
  --pack examples/nist-sp-800-218-ssdf-pack/verification/skills.v5
```

## Skills

- `prepare-the-organization` — the PO group: defining security requirements (including for the infrastructure itself), roles and responsibilities, supporting toolchains, criteria for security checks, and secured development environments.
- `protect-the-software` — the PS group: protecting all forms of code from unauthorized access and tampering, release-integrity verification mechanisms, and archiving each release.
- `produce-well-secured-software` — the PW group: security design and design review, third-party software verification, reuse of well-secured software, secure coding practices, hardened compilation and build processes, code review and static analysis, executable testing, and secure defaults.
- `respond-to-vulnerabilities` — the RV group: ongoing vulnerability identification, risk-based remediation, and root-cause analysis that feeds the other groups.

## Sources and license

Content is original paraphrase. The primary source is NIST SP 800-218, SSDF v1.1 (February 2022), on [csrc.nist.gov/pubs/sp/800/218/final](https://csrc.nist.gov/pubs/sp/800/218/final), checked 2026-12-28; the publication PDF was parsed directly to verify the practice names and the 20-practice structure. Source-specific citations are in each skill. The publication is a work of the United States government and is not restricted by copyright within the US; this pack paraphrases rather than reproduces it. Pack content is licensed Apache-2.0 as an original collection and does not relicense the linked materials.

## Contribution disclosure

Prepared with AI assistance. Before submission, the human contributor must review the content, confirm the license and source rights, and approve publication under Apache-2.0. The pack is an original paraphrase/checklist, not a copy of the NIST publication text; see `NOTICE.md` for source and endorsement boundaries.
