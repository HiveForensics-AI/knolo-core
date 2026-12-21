# Give ellmer one calculation. Keep the samples, MCP transport and paths local.
# Use a fresh R session with a single trusted Knolo config from prepare.mjs.
p90_tool <- function(samples_ms, config, mcp, cli, node = Sys.which("node")) {
  if (!is.numeric(samples_ms) || is.object(samples_ms) ||
      !is.null(dim(samples_ms)) || !length(samples_ms) ||
      any(!is.finite(samples_ms)) || any(samples_ms < 0)) {
    stop("Expected a nonempty vector of finite, nonnegative milliseconds")
  }
  path <- function(x) normalizePath(x, winslash = "/", mustWork = TRUE)
  config <- path(config)
  cli <- path(cli)
  node <- unname(path(node))
  mounts <- jsonlite::read_json(config)$mounts
  stopifnot(length(mounts) == 1L)
  pin <- mounts[[1L]]
  stopifnot(identical(pin$id, "manual"))

  client <- tempfile("ellmer-", fileext = ".json")
  server <- list(command = node, args = c(path(mcp), "--config", config))
  jsonlite::write_json(
    list(mcpServers = list(knolo = server)), client, auto_unbox = TRUE
  )
  tools <- mcptools::mcp_tools(client)
  names(tools) <- vapply(tools, function(x) x@name, character(1))
  required <- c("knolo_verify", "knolo_search", "knolo_get")
  if (anyDuplicated(names(tools)) || !all(required %in% names(tools))) {
    stop("Expected one Knolo server in a fresh R session")
  }

  call <- function(name, ...) {
    result <- do.call(tools[[name]], list(...))
    if (!is.null(result@error) || is.null(result@value)) {
      stop("Knolo call failed for ", name)
    }
    result@value
  }
  receipt <- function(...) {
    processx::run(node, c(cli, "receipt", ...), timeout = 30000)$stdout
  }
  check_pin <- function(x) {
    stopifnot(
      identical(x$stateRoot, pin$stateRoot),
      identical(x$byteSha256, pin$sha256)
    )
  }

  summarize <- function(edition) {
    if (!is.character(edition) || length(edition) != 1L ||
        !edition %in% c("2024", "2025")) {
      stop("Unknown report edition")
    }
    verified <- call("knolo_verify", imageId = pin$id)$results
    stopifnot(
      length(verified) == 1L, isTRUE(verified[[1]]$valid),
      identical(verified[[1]]$imageId, pin$id)
    )
    check_pin(verified[[1]])

    # Asking for two hits makes an ambiguous rule visible.
    key <- paste0("latency", edition)
    search <- call("knolo_search", query = key, imageIds = list(pin$id), limit = 2L)
    if (length(search$hits) != 1L || length(search$receipts) != 1L) {
      stop("Expected exactly one rule for ", key)
    }
    hit <- search$hits[[1]]
    ref <- search$receipts[[1]]
    stopifnot(
      identical(hit$kind, "chunk"), identical(hit$match, "all"),
      identical(hit$imageId, pin$id), identical(ref$imageId, pin$id),
      identical(hit$stateRoot, pin$stateRoot),
      identical(ref$stateRoot, pin$stateRoot),
      identical(ref$receiptId, hit$receiptId)
    )
    chunk <- call(
      "knolo_get", imageId = pin$id, stateRoot = pin$stateRoot,
      objectId = hit$objectId
    )
    stopifnot(
      identical(chunk$imageId, pin$id), identical(chunk$kind, "chunk"),
      identical(chunk$objectId, hit$objectId),
      identical(chunk$stateRoot, pin$stateRoot)
    )

    bundle <- tempfile("query-", fileext = ".json")
    receipt("export", ref$receiptId, "--config", config, "--redact", "--out", bundle)
    replay <- jsonlite::parse_json(receipt("verify", bundle, "--pack", pin$path))
    check_pin(replay)
    saved <- jsonlite::read_json(bundle)$receipt
    stopifnot(
      isTRUE(replay$ok), isTRUE(replay$redactedCaller),
      identical(replay$integrity, "record-and-replay"),
      identical(replay$decision, "allow"),
      identical(replay$principal, pin$principal),
      identical(replay$receiptId, ref$receiptId),
      identical(saved$query, key), length(saved$queryResult$hits) == 1L,
      identical(saved$queryResult$hits[[1]]$objectId, hit$objectId)
    )

    rule <- jsonlite::parse_json(chunk$content)
    stopifnot(
      identical(rule$report, key), identical(rule$unit, "ms"),
      identical(rule$p, 0.9),
      identical(rule$type, 1L) || identical(rule$type, 7L)
    )
    value <- stats::quantile(samples_ms, probs = rule$p, type = rule$type, names = FALSE)
    list(
      edition = edition, type = rule$type, n = length(samples_ms), p90_ms = value,
      objectId = hit$objectId, stateRoot = pin$stateRoot, receiptId = ref$receiptId
    )
  }

  ellmer::tool(
    summarize,
    name = "report_p90",
    description = "Compute p90 in milliseconds for the local sample using one report edition.",
    arguments = list(edition = ellmer::type_enum(c("2024", "2025")))
  )
}
