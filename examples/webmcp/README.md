# Did a wider search find more?

A reviewer has two Knolo query receipts and one V5 image. A browser agent
needs to know whether raising the hit limit found more material to review.
The reviewer can share four numbers without putting the query, object IDs,
file names or source text in a tool result.

## Try it locally

From the repository root with Node 20+ and the workspace dependencies installed,
run these commands in a POSIX shell. Python 3 serves the temporary site on
loopback. There is no model, API key or external service.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node --test examples/webmcp/smoke.mjs
site="$(node examples/webmcp/prepare.mjs)"
python3 -m http.server 8754 --bind 127.0.0.1 --directory "$site"
```

Open [the comparison](http://127.0.0.1:8754/). The two examples use real
searches over the [Glama demo](../glama/README.md) and redacted CLI exports.
Redaction omits the caller and retains the query. Only public sample data
and the static app belong in the served directory.

| Example     | Query              | Limit 1 | Limit 4 |
| ----------- | ------------------ | ------: | ------: |
| Missing hit | `knolo OR refunds` |       1 |       2 |
| Exact fit   | `refunds`          |       1 |       1 |

You can also select two exported query bundles (`.json`) and their image
(`.v5`) together, in either receipt order. The page reads those files locally.
Use small images since the browser holds them in memory. Stop the server with
Ctrl+C and discard the temporary site when done.

## Browser agent check

Use a browser with [WebMCP](https://developer.chrome.com/docs/ai/webmcp)
enabled for testing. The comparison also works without WebMCP.

1. Choose **Try a missing hit**, then **Share counts via WebMCP**. Ask the
   browser agent to call `knolo_search_windows` with no arguments.
2. Expect `{"narrowLimit":1,"narrowHits":1,"wideLimit":4,"wideHits":2}`.
3. Switch to **Try an exact fit**. The previous tool disappears. Share the
   new comparison to get a wide hit count of one. **Stop sharing** revokes
   the tool and keeps the local comparison. **Clear** also clears the result.

The [native smoke test](http://127.0.0.1:8754/smoke.html) uses the public
sample to register, discover, execute and revoke the tool in this document.
It reports SKIP when the browser lacks the testing API. The Node tests use a
stand-in for registration and run without browser support.

## Reading the result

Both bundles must replay against the same bytes with an allow decision,
the same principal, query text and text plan except for the limit. The earlier
authorized hits must be a prefix of the wider list. Counts come from replayed
authorization, since a receipt can contain fewer excerpts than allowed hits.
An evidence receipt that only checks pins cannot answer this question.

The comparison says nothing about the identity of a redacted caller, whether
more hits exist past the wider limit, or whether the underlying claims are true.
Sharing controls this tool's output. A browser agent with page access may
already see what is on screen.
