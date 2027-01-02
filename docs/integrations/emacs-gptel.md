# Emacs (mcp.el + gptel)

Emacs can launch the published Knolo MCP server over stdio using `mcp.el`
(`mcp-hub`) and bridge its tools into `gptel` via `gptel-integrations`. The
example is [`examples/emacs-gptel/init.el`](../../examples/emacs-gptel/init.el).
Knolo does not call a model and does not read an API key. Your `gptel` backend
owns the model.

Add the `use-package` configuration to `init.el`:

```elisp
(use-package gptel
  :ensure t
  :config
  (setq gptel-use-tools t)
  (require 'gptel-integrations))

(use-package mcp
  :ensure t
  :after gptel
  :custom
  (mcp-hub-servers
   '(("knolo"
      . (:command "npx"
         :args ("-y" "@knolo/mcp@0.2.7" "--config" "/absolute/knolo-mcp.json")))))
  :config
  (require 'mcp-hub)
  :hook (after-init . mcp-hub-start-all-server))
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or invalid config
fails closed. `npx` and Node 20+ must be on Emacs's `exec-path` / `PATH`.
`@knolo/mcp@0.2.7` is the npm release. `mcp.el` uses a stdio process
connection (`:command` and `:args`) when `:command` is provided. The server
does not listen on a port and has no `:url` endpoint.

Requires Emacs 30+ (required by `mcp.el`), `mcp`, and `gptel`. Run
`M-x mcp-hub` to inspect or restart the Knolo server process,
`M-x gptel-mcp-connect` (or the `gptel-menu` transient) to register Knolo's
tools in `gptel-tools` under the `mcp-knolo` category, and
`M-x gptel-mcp-disconnect` to unregister them.

## Security and verification boundaries

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, `objectId`, `stateRoot`, and `receiptId`
(`qr_...`). Use `knolo receipt export`, `knolo receipt verify`, and
`knolo receipt cite` (`@knolo/cli@6.2.14`) to produce a
`knolo-verified-answer-v1` citation object offline (see
[Portable receipt bundle](../guides/receipt-bundle.md) and
[Verified answer](../guides/verified-answer.md)).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.
`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/emacs-gptel/smoke.mjs
```

The smoke test parses `examples/emacs-gptel/init.el` as Elisp s-expressions,
mounts two pinned V5 images over workspace `@knolo/mcp` stdio, checks per-pack
receipts match hits, verifies and cites offline, and confirms missing config,
tampered pins, and unwritable `auditDir` fail closed. It does not install or
run Emacs.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/emacs-gptel/README.md`](../../examples/emacs-gptel/README.md).
