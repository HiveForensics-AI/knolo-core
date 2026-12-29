# JSON Patch Review Pack

An original Apache-2.0 Knowledge Pack for reviewing partial configuration updates. It covers guarded changes, pointer resolution and failure triage. The skills provide a review procedure and link to the governing standards. They do not implement a patch engine.

## Verify the pinned image

- skills.v5 SHA-256 `aa37a3d090332484959739095e0d65571d8b726357055200b96edaec04e8b4cf`
- stateRoot `sha256-793007e1ebf14c825079464b57274ca3d95cb817218141c6d7a9c1b2bcf5eadd`

The image and pins are in `verification/`. With Node.js 24.16+ and workspace dependencies installed, run from the repository root.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/json-patch-review-pack/verify.mjs
```

The verifier searches the pinned image through the local MCP server, exports a redacted receipt, checks its replay and citation, and confirms that a modified digest is rejected. Receipt integrity establishes what the search used, not the correctness of every statement.

To regenerate after editing skills, run `node examples/json-patch-review-pack/build.mjs` and update the pins above from `verification/pins.json`. Rebuilding can change build metadata and the image digest.

## Sources and license

The original review checklists reference [RFC 6902](https://www.rfc-editor.org/rfc/rfc6902), [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901) and [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789). The pack content is licensed under Apache-2.0. The linked standards remain subject to their own terms.

Prepared with AI assistance. No hosted model, private data or production writes are needed.
