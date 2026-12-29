# Which percentile did the report use?

One queue recorded response times of 41, 12, 8, 24 and 200 milliseconds. Did the 90th percentile exceed 150 ms? It depends on the edition of the reporting manual.

| Example edition | Rule recovered from the pinned image | p90 | Over 150 ms? |
| --- | --- | ---: | --- |
| 2024 | R type 1, nearest rank | 200 ms | Yes |
| 2025 | R type 7, linear interpolation | 136.4 ms | No |

The first method takes observation 5 in sorted order. The second uses position 4.6, giving `0.4 * 41 + 0.6 * 200`. The two editions and the sample are fictional.

## Run offline

I tested with Node 24, R 4.5.0, [ellmer](https://ellmer.tidyverse.org/) 0.5.2, [mcptools](https://posit-dev.github.io/mcptools/) 1.0.3, jsonlite 2.0.0 and processx 3.10.0. Prepare the R packages once with `install.packages(c("ellmer", "mcptools", "jsonlite", "processx"))` in R. After the [workspace setup](../../CONTRIBUTING.md), run these from the repository root.

```sh
npm run build --workspace @knolo/mcp
Rscript --vanilla examples/ellmer/smoke.R
```

The smoke creates an ellmer chat with an unused loopback URL and invokes the registered tool locally via `chat$get_tools()`. It makes no provider request. No model, key, Hub account or running server is required. Each row printed includes the receipt ID from that run. It also checks invalid samples, an unknown edition, a changed image after startup and two incompatible rules for one year.

To check the published CLI and MCP server instead, set `KNOLO_PACKAGES` to an absolute directory containing `cli/bin/knolo.mjs` and `mcp/bin/knolo-mcp.mjs`, such as the `node_modules/@knolo` in a separate npm install. The fixture still uses the local build of `@knolo/core`.

## Register the tool in R

Start a fresh R session from the repository root. Supply your own ellmer `chat` and run the following. Choose an empty destination that does not yet exist.

```r
source("examples/ellmer/p90.R")
home <- tempfile("report-")
processx::run("node", c("examples/ellmer/prepare.mjs", home))
chat$register_tool(p90_tool(
  samples_ms = c(41, 12, 8, 24, 200),
  config = file.path(home, "knolo.json"),
  mcp = "packages/mcp/bin/knolo-mcp.mjs",
  cli = "packages/cli/bin/knolo.mjs"
))
chat$get_tools()[["report_p90"]](edition = "2025")
```

Use one trusted local configuration per process. `mcptools` keeps a session-wide server registry and replaces a server with the same name. The example uses the name `knolo`. Exit the session to finish the stdio client. For durable records use a new directory outside the R temporary tree and keep the config, policy, image and audit directory.

Only `report_p90(edition)` is registered with the chat. The raw sample stays in its R closure. A connected model could receive the aggregate and evidence identifiers. The tool exposes no arbitrary query, file path, R expression or choice of quantile algorithm.

1. [prepare.mjs](prepare.mjs) makes a V5 image with two JSON chunks and a deny-by-default policy allowing the analyst to query and read chunks.
2. [p90.R](p90.R) uses the ellmer tools discovered by `mcptools::mcp_tools()` over stdio. It verifies the configured pin, asks for up to two matches so duplicates are visible and fetches the sole chunk by object ID and state root.
3. The tool exports the query receipt with the caller redacted and replays it against the image. It checks the query, object, principal, allow decision and pin. The returned receipt ID locates the original query under the config's audit directory.
4. R checks the edition, units, probability and allowed method before calling `stats::quantile()`. The receipt establishes which rule was retrieved. The independent arithmetic in [smoke.R](smoke.R) checks the calculation. Neither check establishes that an organization chose the right reporting method.
