# Emacs evidence inspector

Search a pinned local image and press **RET** on a receipt ID to inspect
the evidence for that hit. Two hits can share a receipt. Each button uses
its own image, object, state root and byte range. If the mount has moved
to another root, the read fails with `STATE_ROOT_MISMATCH`. Run the search
again to see the new results.

This example uses [mcp.el](https://github.com/lizqwerscott/mcp.el) over
stdio. No model, API key or listening port is needed. The calls are
synchronous, so use a local server. The configured audit directory records
query text, including searches with no hits.

## Run the offline smoke test

Use Node 20+, Emacs 30.1+ and a checkout of mcp.el. From the repository
root, install the dependencies and build the local server once:

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
git clone https://github.com/lizqwerscott/mcp.el.git ../mcp.el
git -C ../mcp.el checkout 8ecabce10c587df514da08a5082e66d3dbcb2856
```

The test itself runs offline:

```sh
emacs -Q --batch -L ../mcp.el -L examples/emacs-inspector -l knolo-inspector-test.el -f ert-run-tests-batch-and-exit
```

[The ERT test](knolo-inspector-test.el) mounts the [Glama fixture](../glama/README.md)
in a temporary configuration. It discovers the four tools, checks the
image pins with `knolo_verify`, matches the receipt to the local audit
file, and opens a hit through `knolo_get`. It also tests a stale root,
two partial hits sharing a receipt, and a miss. Expect one passing test.
The test stops the child process and removes the temporary directory.

## Try it in the editor

Load [knolo-inspector.el](knolo-inspector.el) with the same client:

```sh
emacs -Q -L ../mcp.el -L examples/emacs-inspector -l knolo-inspector -l mcp-hub
```

Evaluate this in the scratch buffer after replacing both paths. Use an
absolute path to a [Knolo MCP configuration](../../packages/mcp/README.md)
with a writable audit directory, a pinned mount and a principal allowed
to query and read chunks. The name `knolo` is the local connection name.
The server configuration determines the agent identity.

```elisp
(setf (alist-get "knolo" mcp-hub-servers nil nil #'equal)
      '(:command "node"
        :args ("/absolute/knolo-core/packages/mcp/bin/knolo-mcp.mjs"
               "--config" "/absolute/knolo-mcp.json")))
```

1. Run `M-x mcp-hub`, select `knolo` and press `s` to start it.
2. Run `M-x knolo-inspector-search`. Enter the mount ID and a query.
   For the test fixture these are `demo` and `enterprise refunds`.
3. In `*Knolo hits*`, check the match label. A partial hit can omit a
   search term. Use **TAB** to move and **RET** to open the selected
   excerpt in the read-only `*Knolo evidence*` buffer. A receipt records
   the query and its results. It does not establish the truth of a claim.
4. Press `k` on the server in `M-x mcp-hub` when done.
