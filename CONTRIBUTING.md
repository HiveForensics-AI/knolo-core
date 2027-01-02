# Contributing to Knolo

Thanks for helping improve Knolo. This guide covers what to install, how the
repository fits together, and which checks to run before you open a pull
request.

## Licensing and the Contributor Licence Agreement

**By submitting a pull request, patch, or other contribution, you agree to
the Knolo Contributor Licence Agreement.** There is no separate signing
step, bot comment, or form. Submission is the agreement, in the same way
that Apache License 2.0 section 5 treats an intentional inbound
contribution as made under the stated terms.

Inbound contributions are under the [Apache License 2.0](LICENSE) plus the
CLA:

- [CLA overview](CLA.md)
- [Individual Contributor Licence Agreement](legal/ICLA.md)
- [Corporate Contributor Licence Agreement](legal/CCLA.md)

The CLA is a copyright and patent licence to Hive Forensics AI Inc. and
its successors and assigns, including the right to sublicense and
relicense. It is not a copyright assignment. You keep ownership of your
contribution.

If you contribute on behalf of a company or other legal entity, that
entity agrees to the Corporate CLA, and you confirm that you are
authorised to bind it.

### AI-assisted contributions

If any part of a contribution was produced with assistance from an AI
system, say so in the pull request. Name the tool if you can. The human
submitter is responsible for the contribution, including the right to
submit it and the accuracy of the CLA representations.

### Third-party code

Do not copy third-party code into this repository unless its licence is
compatible with Apache-2.0 and you have the right to submit it. Note the
source and the licence in the pull request, and keep any required
copyright or NOTICE text next to the copied files.

## Prerequisites

- **Node.js 20 or newer** and npm. Most packages need `>=20`.
  `@knolo/ai-sdk` and `@knolo/openai-agents` need `>=22`,
  `@knolo/n8n-nodes-knolo` needs `>=22.12`, and `@knolo/mastra` needs
  `>=22.13.0`. `@knolo/openclaw` needs `>=24.16.0`, so Node 22 does not
  cover that workspace.
- **Rust (stable)**, only if you change `packages/core-rust`,
  `packages/icp-canister` or `packages/zed-extension`. CI uses the stable
  toolchain.
- **Python 3.10 through 3.13**, only if you change `packages/core-python`.
  `.github/workflows/python-ci.yml` runs the full matrix on Ubuntu and the test
  suite on Windows and macOS with Python 3.12. The Python jobs in
  `.github/workflows/ci.yml` use 3.12.

## Getting started

```bash
git clone https://github.com/<your-username>/knolo-core.git
cd knolo-core
npm install
npm run build
```

The root `package.json` uses npm workspaces (`packages/*`), so one
`npm install` at the root sets up every TypeScript package.

## Where things live

| Path                     | What it contains                                              |
| ------------------------ | ------------------------------------------------------------- |
| `packages/core`          | `@knolo/core`: pack, mount and verify Knowledge Images        |
| `packages/cli`           | `@knolo/cli`: inspect, verify, Hub search, install, publish   |
| `packages/mcp`           | `@knolo/mcp`: read-only MCP tools on a pinned Knowledge Image |
| `packages/knolo-tools`   | `@knolo/tools`: host-agnostic query, policy and receipts      |
| `packages/reflex`        | `@knolo/reflex`: behavior packs (versioned separately)        |
| `packages/ingest-pdf`    | `@knolo/ingest-pdf`: local PDF ingest with source locators    |
| `packages/case-timeline` | `@knolo/case-timeline`: cited statement timeline prototype    |
| `packages/core-rust`     | Native Rust V5 kernel and verifier                            |
| `packages/core-python`   | Python V5 verifier and query package                          |
| `packages/*`             | Framework integrations (AI SDK, Mastra, LangChain, and more)  |
| `spec/`                  | KIP contracts, including KAR-1                                |
| `conformance/`           | Cross-runtime fixtures and acceptance tests                   |
| `docs/`                  | Guides for KAR, Cortex, composition, integrations and Hub     |
| `examples/`              | Framework and product integration examples                    |

See the [documentation index](docs/README.md) for the full list of guides.

## Before you open a pull request

Run the tests for the package you changed, then the release check from the
repository root:

```bash
npm run test --workspace <package-name>   # for example @knolo/mcp
npm run release:check
```

`release:check` builds every workspace, checks V5 release rules and release
metadata, validates documentation links (`npm run docs:check`) and checks
package publication and archives.

If you changed Rust code:

```bash
npm run test:rust
```

If you only changed documentation, `npm run docs:check` is the quickest check
that every relative link still resolves.

## Rules for format changes

Changes to byte formats, digest domains, identity rules or required sections
must include updated specification text in `spec/` and updated cross-runtime
fixtures in `conformance/`. TypeScript and Rust must keep passing the same
golden vectors.

## Hub tokens

If you test Hub commands locally:

- Use a dashboard `kno_…` token with `knolo login --token kno_…`.
- Do not set `PACKS_READ_WRITE_TOKEN` in the CLI. That is Hub's store secret.
- A `401` usually means the `Bearer` word is missing from the
  `Authorization` header or the token was revoked.
- Use `KNOLO_HUB_URL` or `--registry` to point the CLI at a local Hub.

## Pull request tips

- Keep each pull request focused on one change.
- Say what changed, why it helps and how you tested it.
- Never commit tokens, keys or `.env` files.

## Questions

If something in this guide is unclear or out of date, open an issue.
