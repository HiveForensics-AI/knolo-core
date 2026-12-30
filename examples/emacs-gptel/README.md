# Emacs (mcp.el + gptel)

MCP server configuration for [Emacs](https://www.gnu.org/software/emacs/) using
[`mcp.el`](https://github.com/lizqwerscott/mcp.el) (`mcp-hub`) and
[`gptel`](https://github.com/karthink/gptel) (`gptel-integrations`). The Knolo
server runs locally over stdio and does not call a model or read an API key.
Your `gptel` backend owns the model.

## Configuration

Add the snippet from [`init.el`](init.el) to your Emacs `init.el`:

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

Without `use-package`, set `mcp-hub-servers` directly after loading `mcp-hub`
and `gptel-integrations`:

```elisp
(require 'gptel-integrations)
(require 'mcp-hub)
(setq gptel-use-tools t)
(setq mcp-hub-servers
      '(("knolo"
         . (:command "npx"
            :args ("-y" "@knolo/mcp@0.2.7" "--config" "/absolute/knolo-mcp.json")))))
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or invalid config
fails closed. `npx` and Node 20+ must be on Emacs's `exec-path` / `PATH`. The
server does not listen on a port and has no `:url` endpoint.

## Install and usage

- Requires Emacs 30+ (required by `mcp.el`), `mcp` from MELPA, and `gptel`
  with `gptel-integrations.el`.
- Run `M-x mcp-hub` to open the MCP server management buffer (`s` to start,
  `k` to stop, `r` to restart, `l` to inspect logs).
- Run `M-x gptel-mcp-connect` (or open `gptel-menu`) to register Knolo's tools
  in `gptel-tools` under the `mcp-knolo` category.
- Run `M-x gptel-mcp-disconnect` to unregister the tools (and optionally shut
  down the server process).

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Pins, policy, and the audit directory stay in the Knolo config file. Tool
arguments cannot override caller identity, mounted images, or policy.

## Receipts and citations

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out bundle.json
npx -y @knolo/cli@6.2.14 receipt verify bundle.json --pack /absolute/pack.v5
npx -y @knolo/cli@6.2.14 receipt cite bundle.json --pack /absolute/pack.v5
```

Receipts are integrity checks, not proof of truth.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/emacs-gptel/smoke.mjs
```

`smoke.mjs` parses `init.el` as Emacs Lisp s-expressions, mounts two pinned V5
Knowledge Images ([`examples/glama`](../glama/README.md) and a temporary
ops-policy fixture), drives `@knolo/mcp` over stdio through `initialize`,
`tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`,
verifies per-pack `qr_` receipts match hits from both packs, runs offline
`knolo receipt export`/`verify`/`cite` (`knolo-verified-answer-v1`), and
confirms missing configs, tampered pins, and unwritable `auditDir` fail closed.
It does not invoke Emacs, `npx`, a model, or the network.

## Related

- [Emacs (mcp.el + gptel) integration](../../docs/integrations/emacs-gptel.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
