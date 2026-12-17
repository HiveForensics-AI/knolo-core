# Knolo in Emacs

Use [mcp.el](https://github.com/lizqwerscott/mcp.el) to search a pinned
Knowledge Image from Emacs. The client starts Knolo over stdio. No model,
HTTP service or API key is needed for the example.

## Connect one server

1. Install mcp.el and its jsonrpc dependency. The smoke test below was
   developed with Emacs 30.2 and mcp.el at
   `8ecabce10c587df514da08a5082e66d3dbcb2856`.
2. Create a [Knolo MCP config](../../packages/mcp/README.md#config) with
   a pinned image, a policy and a writable audit directory. Use local
   absolute paths. The config's `agentId` must be allowed by the mount's
   `agents` list.
3. Build the server from the repository root with
   `npm run build --workspace @knolo/mcp`. Make sure Node is on Emacs's
   `exec-path`. Evaluate this after adjusting the paths:

```emacs-lisp
(require 'mcp-hub)
(load "/absolute/knolo-core/examples/emacs/knolo-emacs.el")
(let ((entry (knolo-emacs-server
              "/absolute/knolo-mcp.json"
              "/absolute/knolo-core/packages/mcp/bin/knolo-mcp.mjs")))
  (setf (alist-get "knolo" mcp-hub-servers nil nil #'equal) (cdr entry)))
```

If you already have `knolo-mcp` on Emacs's `exec-path`, omit the second
argument to `knolo-emacs-server`. Paths are separate process arguments,
so spaces need no shell quoting. The helper neither starts a process nor
adds project directories to the server's roots.

Open `M-x mcp-hub`, move to the `knolo` row and press `s` to start it.
Check for `knolo_status`, `knolo_search`, `knolo_get` and `knolo_verify`.
To run a search from the scratch buffer, replace `demo` with your mount ID
and evaluate:

```emacs-lisp
(mcp-call-tool (gethash "knolo" mcp-server-connections)
               "knolo_search" '(:imageId "demo" :query "policy" :limit 3))
```

Look for the returned `qr_` ID under your configured `auditDir`. Stop just
this server with `(mcp-stop-server "knolo")`.

## Keep references with an Org note

Place point on the heading for your research note, run
`M-x knolo-emacs-org-receipt`, and paste the search receipt ID.
The heading's `KNOLO_RECEIPTS` property collects distinct IDs without
copying queries, excerpts or local paths. Save the buffer as usual.
To find the evidence later, look up `<ID>.json` in the same audit
directory. Keep that directory with your project. This command checks
the ID format only. It does not verify or embed the receipt.

## Offline smoke test

After the build, run from the repository root. Point `-L` to a checkout of
mcp.el containing `mcp.el` and `mcp-hub.el`. If jsonrpc is installed separately,
add its directory with another `-L`.

```sh
emacs -Q --batch -L /absolute/mcp.el -L examples/emacs \
  -l smoke.el -f ert-run-tests-batch-and-exit
```

The test uses the [Glama fixture](../glama/README.md), a temporary config
with spaces in its path and a private temporary audit directory. It
checks the tool list, performs a real search and matches the receipt
ID to the file on disk. It saves that ID on a temporary Org heading and
checks duplicate and malformed input, multiple IDs and adjacent headings.
It also checks that remote, relative and missing
paths are rejected. To test an installed server instead of the workspace
build, set `KNOLO_MCP_ENTRY` to the absolute path of its `knolo-mcp.mjs`.
