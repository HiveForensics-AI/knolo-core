# Run from the repository root in a fresh process. No provider request.
options(warn = 2)
here <- file.path("examples", "ellmer")
source(file.path(here, "p90.R"))
node <- Sys.which("node")
packages <- Sys.getenv("KNOLO_PACKAGES", "packages")
mcp <- file.path(packages, "mcp", "bin", "knolo-mcp.mjs")
cli <- file.path(packages, "cli", "bin", "knolo.mjs")
stopifnot(nzchar(node), file.exists(mcp), file.exists(cli))

prepare <- function(...) {
  target <- tempfile("report with spaces ")
  processx::run(node, c(file.path(here, "prepare.mjs"), target, ...), timeout = 30000)
  file.path(target, "knolo.json")
}
expect_failure <- function(expr, pattern) {
  err <- tryCatch({ force(expr); NULL }, error = identity)
  if (is.null(err) || !grepl(pattern, conditionMessage(err), fixed = TRUE)) {
    stop("Missing expected failure for ", pattern, ". Got ", as.character(err))
  }
}

config <- prepare()
samples <- c(41, 12, 8, 24, 200)
chat <- ellmer::chat_openai_compatible(
  model = "offline-demo", base_url = "http://127.0.0.1:1/v1"
)
chat$register_tool(p90_tool(samples, config, mcp, cli))
tools <- chat$get_tools()
stopifnot(identical(names(tools), "report_p90"))
report <- tools[["report_p90"]]

# Nearest rank selects the maximum. Type 7 interpolates at index 4.6.
a <- report("2024")
b <- report("2025")
stopifnot(
  identical(a$type, 1L), identical(b$type, 7L),
  a$n == 5L, b$n == 5L, a$p90_ms == 200,
  abs(b$p90_ms - (0.4 * 41 + 0.6 * 200)) < 1e-10,
  a$p90_ms > 150, b$p90_ms < 150,
  identical(a$stateRoot, b$stateRoot),
  !identical(a$receiptId, b$receiptId),
  !identical(a$objectId, b$objectId)
)
for (result in list(a, b)) {
  cat(result$edition, "type", result$type, "p90", result$p90_ms, "ms",
      result$receiptId, "\n")
}
cat("state root", a$stateRoot, "\n")

expect_failure(report("2026"), "Unknown report edition")
for (bad in list(NA_real_, Inf, -1, numeric(), "12", 1:3 + 0i)) {
  expect_failure(p90_tool(bad, config, mcp, cli), "nonnegative milliseconds")
}
# A changed image must stop the calculation even in an established session.
writeBin(as.raw(0), file.path(dirname(config), "manual.v5"))
expect_failure(report("2024"), "Knolo call failed for knolo_verify")

ambiguous <- p90_tool(samples, prepare("--ambiguous"), mcp, cli)
expect_failure(ambiguous("2025"), "Expected exactly one rule")
cat("Checked unsupported edition, invalid samples, changed image and two conflicting rules\n")
