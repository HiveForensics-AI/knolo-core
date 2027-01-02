# Knolo documentation

This directory contains the public implementation direction, release, and
operational guides for Knolo.

The docs site is [https://www.knolo.dev/docs](https://www.knolo.dev/docs).

## Start here

- [First 5 minutes](guides/first-five-minutes.md) — pack a local folder of
  documents into a V5 Knowledge Image, query it, and verify the receipt. A
  receipt confirms that the bytes and the plan match. It is not a truth
  verdict.
- [Migrate a V4 pack to V5](guides/v4-to-v5-migration.md) — migration for an
  existing V4 artifact. This is not the first-run path.
- [Two agents sharing knowledge](guides/agents-sharing-knowledge.md) — pack a
  Knowledge Image, pin it, mount it from a second agent, and verify the
  mounted image. A receipt is an integrity check. `SATISFIED` is not a
  search result.
- [Share a box image and mount it](guides/pack-share-mount.md) — build a
  skills image with `knolo-box`, copy the pin, and mount it for a second
  agent. Memory and transcripts stay private.
- [Schedule a rebuild and republish](guides/scheduled-rebuild.md) — a host
  routine runs `knolo-box ensure-fresh`, then export. Publish stays a
  separate network step.
- [Cite a derived pack](guides/compose-packs.md) — compose an upstream image
  with a pack you built. The citation is a sidecar. Both state roots stay put.
- [Verified answer](guides/verified-answer.md) — paste a
  `knolo-verified-answer-v1` object after `knolo receipt cite`. It points at
  a receipt bundle.
- [Portable receipt bundle](guides/receipt-bundle.md) — export a query or
  evidence receipt and verify it with the pinned image. A receipt is an
  integrity check.
- [Run log](guides/runlog.md) — write, verify, and redact a hash-chained
  agent run log. A run log is an integrity check.
- [Cited case timeline](guides/case-timeline.md) — build a local cited
  transaction timeline from synthetic bank-statement PDFs and verify the
  export offline. A receipt proves integrity, not truth.
- [Claim-level freshness receipt](guides/freshness-receipt.md) — audit
  `review_by`, `owner`, and `source` metadata before packing or on a V5 image
  with `knolo freshness`. A freshness receipt checks declared metadata and does
  not verify claim truth.
- [Persona packs](guides/persona-packs.md) — `knolo persona` builds a signed
  voice pack on the current image and KITE. Knolo core does not call a model.
  The host owns the model. npm `latest` for the CLI is `6.2.14` and includes
  `knolo persona`.
- [V5 roadmap](ROADMAP.md) — delivered foundation, release hardening, and the
  next implementation waves.
- [Release guide](RELEASE.md) — preflight checks and publication commands for
  npm and crates.io, plus legacy runtime boundaries.
- [V5 host deployment boundary](V5_HOST_DEPLOYMENT.md) — adapter ownership,
  deployment sequence, retry behavior, and monitoring boundaries.
- [V5 coordination boundary](V5_COORDINATION.md) — durable writer leases,
  stale recovery, authorization gates, and production sync application.
- [V5 interoperability boundary](V5_INTEROPERABILITY.md) — frozen vectors,
  receipt/root rules, runtime compatibility, and trust limits.
- [V5 specification index](../spec/README.md) — KIP byte, root, runtime, and
  management contracts.
- [V5 conformance fixtures](../conformance/v5/README.md) — shared binary
  fixtures consumed by TypeScript and Rust.
- [V4 conformance fixtures](../conformance/README.md) — retrieval and TrustBench
  compatibility baseline.
- [VQF-1 benchmarks](VQF1_BENCHMARKS.md) — reproducible ordinary and opt-in
  physical-compression measurements.
- [VQF-1 implementation status](VQF1_IMPLEMENTATION.md) — internal codecs,
  source spans, VQF envelope semantics, limits, and validation commands.
- [VQF-1 format freeze boundary](VQF1_FORMAT_FREEZE.md) — portable
  object/event envelope rules and the TypeScript-only encoder boundary.
- [VQF-1 lexical status](VQF1_LEXICAL_STATUS.md) — why lexical postings remain
  a TypeScript runtime artifact.
- [VQF-1 next phases](VQF1_NEXT_PHASES.md) — decoder parity, hardening, and
  release handoff.
- [Reflex 0.2 empirical intelligence plan](REFLEX_0.2_PLAN.md) — provenance,
  clustering, capability calibration, MRS frontiers, and benchmark gates.
- [Evidence Gate implementation plan](EVIDENCE_GATE_IMPLEMENTATION_PLAN.md) —
  claim-level evidence decisions, certificates, verification, and the first
  product pilot.
- [Knolo for OpenClaw implementation plan](OPENCLAW_IMPLEMENTATION_PLAN.md) —
  read-only V5 plugin scope, tool and audit contracts, delivery phases, and
  later grounding and memory modes.
- [`@knolo/openclaw`](../packages/openclaw/README.md) — local V5 mounts,
  policy-aware retrieval, query records, and the native OpenClaw tool plugin.
- [`@knolo/mcp`](../packages/mcp/README.md) — the same read-only V5 tools over
  MCP stdio. A mount can pin a KAR graph and add read-only evaluation,
  verification, and Cortex trace checks. Pins, policy checks, and receipts
  come from [`@knolo/tools`](../packages/knolo-tools/README.md). Caller
  identity comes from the server config.
- [`@knolo/ai-sdk`](../packages/ai-sdk/README.md) — Vercel AI SDK tools over
  [`@knolo/tools`](../packages/knolo-tools/README.md). Knolo does not call a
  model. A search returns a query receipt. `SATISFIED` means evidence
  requirements were met. `@knolo/ai-sdk@0.1.3` is published. `@knolo/ai-sdk@0.1.0` does not include the KITE host tools.
- [Knolo Verify action](../.github/actions/knolo-verify/README.md) — composite
  GitHub Action that runs a pinned `@knolo/cli` over committed packs, images,
  KAR artifacts, attestations, and Cortex traces. It does not add verification
  rules.
- [`@knolo/evidence-gate`](../packages/evidence-gate/README.md) — the current
  TypeScript vertical slice for deterministic claim-level verification.
- [`@knolo/ingest-pdf`](../packages/ingest-pdf/README.md) — local PDF
  text-layer ingest with file, page, line, and character locators. OCR is an
  optional adapter.
- [`@knolo/case-timeline`](../packages/case-timeline/README.md) — cited
  transaction timeline, gap flags, and an offline verification export. The
  tool is designed to support evidence work. It is not a claim of
  admissibility.
- [KAR](kar/README.md) — minimum evidence-set retrieval over a Committed
  Evidence Graph. Import it from `@knolo/core/kar`. The root `@knolo/core`
  entry does not load it.
- [Composition](composition/README.md) — offline citations and attestations.
  Import it from `@knolo/core/composition`. It does not change KAR or V5 roots.
- [Cortex](cortex/README.md) — bounded evidence retrieval and a verifiable
  trace. Import it from `@knolo/core/cortex`. This is not the root memory
  helper `createCortex`. Verification does not mean an answer is true.
- [KITE](kite/README.md) — typed obligations, declared changes, and a
  replayable certificate. Import it from `@knolo/core/kite`. The root
  entry does not load it. A verdict is not universal truth.
- [Flight logs](flight/README.md) — offline packing of a `flight-events-1`
  document into a V5 Knowledge Image. A pass means evidence requirements
  were met. It does not mean a flight was safe or compliant.
- [Skills](skills/README.md) — `knolo skill` creates a skill pack for the
  host agent. These commands are part of Knolo. A receipt is an integrity
  check. It does not mean a claim is proven. `publish` and `install` use
  `https://hub.knolo.dev`. `--hub` is a local directory for an offline
  catalog. The hub stores packs and does not answer questions. Box stays
  separate.
- [Community hub and one install path](hub/COMMUNITY.md) — how the CLI,
  Box, MCP, and hub.knolo.dev fit one setup. `knolo setup` prepares a
  local index when Box is available and prints the hub next steps.
- [Code image](code/README.md) — local V4 pack of a workspace and the Grok
  Build plugin that retrieves structure before full chunks. The published
  `@knolo/code` check is recorded on that page. npm `latest` is `0.1.3`.
- [Google ADK](integrations/google-adk.md) — Python and TypeScript agents
  that call published `@knolo/mcp@0.2.7` over stdio. A search returns a query
  receipt. Verification checks the image. `SATISFIED` means evidence
  requirements were met.
- [Microsoft Agent Framework](integrations/microsoft-agent-framework.md) —
  a Python agent that calls published `@knolo/mcp@0.2.7` over stdio.
  A search returns a query receipt and an object id. Verification checks
  the image. `SATISFIED` means evidence requirements were met.
- [OpenAI Agents SDK](integrations/openai-agents.md) — TypeScript and Python
  smokes that call published `@knolo/mcp@0.2.7` over stdio, and native
  `@knolo/openai-agents` tools. Knolo does not call a model. A search returns
  a query receipt. `SATISFIED` means evidence requirements were met.
  `@knolo/openai-agents@0.1.3` is published. `@knolo/openai-agents@0.1.0` does not include the KITE host tools.
- [Strands Agents SDK](integrations/strands-agents.md) — TypeScript and Python
  smokes that call published `@knolo/mcp@0.2.7` over stdio through Strands
  `McpClient` / `MCPClient`. Knolo does not call a model. A search returns a
  query receipt and `knolo_verify` checks the image pin. `SATISFIED` means
  evidence requirements were met.
- [Anthropic Agent Skill](integrations/anthropic-skills.md) — a Claude Code
  plugin that loads a Knolo skill and registers `@knolo/mcp@0.2.7` over
  stdio. The skill answers through the mounted tools and cites `imageId`,
  `objectId`, and `stateRoot`. A receipt is an integrity check. `SATISFIED`
  means evidence requirements were met. The upstream skills listing is
  separate.
- [Pydantic AI](integrations/pydantic-ai.md) — a Python smoke that calls
  published `@knolo/mcp@0.2.7` over stdio. Knolo does not call a model. A
  search returns a query receipt. `SATISFIED` means evidence requirements
  were met.
- [AgentScope](integrations/agentscope.md) — a Python smoke that calls
  published `@knolo/mcp@0.2.7` over stdio through AgentScope `MCPClient`.
  Knolo does not call a model. A search returns a query receipt.
  `SATISFIED` means evidence requirements were met. The client is closed
  at the end.
- [Agno](integrations/agno.md) — a Python smoke that calls published
  `@knolo/mcp@0.2.7` over stdio through Agno `MCPTools`. Knolo does not call
  a model. A search returns a query receipt. `SATISFIED` means evidence
  requirements were met.
- [CrewAI](integrations/crewai.md) — a Python smoke that calls published
  `@knolo/mcp@0.2.7` over stdio through CrewAI `MCPServerAdapter`. Knolo does
  not call a model. A search returns a query receipt. `SATISFIED` means
  evidence requirements were met.
- [Haystack](integrations/haystack.md) — a Python smoke that calls published
  `@knolo/mcp@0.2.7` over stdio through Haystack `MCPToolset`. Knolo does not
  call a model. A search returns a query receipt. `SATISFIED` means evidence
  requirements were met.
- [smolagents](integrations/smolagents.md) — a Python smoke that calls
  published `@knolo/mcp@0.2.7` over stdio through `ToolCollection.from_mcp`.
  Knolo does not call a model. A search returns a query receipt. `SATISFIED`
  means evidence requirements were met.
- [Langflow](integrations/langflow.md) — a Python smoke that calls published
  `@knolo/mcp@0.2.7` over stdio. Knolo does not call a model. A search
  returns a query receipt. `SATISFIED` means evidence requirements were met.
- [Dify](integrations/dify.md) — Dify 1.19.0 registers an MCP server by
  an http or https URL. A Python smoke calls published `@knolo/mcp@0.2.7`
  over stdio. Knolo does not call a model. A search returns a query
  receipt. `SATISFIED` means evidence requirements were met.
- [Docker](integrations/docker.md) — a stdio image of `@knolo/mcp` built
  from this repository. It does not listen on a port. A bad pin exits before
  the server accepts a tool call. An unwritable audit directory returns no
  hits. The image is not on Docker Hub. The catalog pull request is separate.
- [Eclipse Theia AI](integrations/theia.md) — an
  `ai-features.mcp.mcpServers.knolo` settings entry for Theia AI. The server
  does not listen on a port. `@knolo/mcp@0.2.7` is the published command. A
  missing config fails closed.
- [Goose](integrations/goose.md) — a stdio extension draft for Goose. The
  server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command Goose launches. Goose no longer accepts new third-party directory
  entries. Publish the server to the official MCP Registry.
- [Continue](integrations/continue.md) — a stdio block for Continue agent
  mode. The server does not listen on a port. `@knolo/mcp@0.2.7` is the
  published command. Publishing the block to Continue Hub is a separate
  account step.
- [OpenCode](integrations/opencode.md) — a local stdio server for OpenCode.
  The server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. A missing config fails closed.
- [Windsurf](integrations/windsurf.md) — a local stdio server for Windsurf.
  The server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. A missing config fails closed.
- [Kiro](integrations/kiro.md) — a local stdio server for Kiro. The server does
  not listen on a port. `@knolo/mcp@0.2.7` is the published command. A missing
  config fails closed.
- [Kilo Code](integrations/kilo-code.md) — a local stdio server for Kilo Code.
  The server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. A missing config fails closed.
- [LibreChat](integrations/librechat.md) — a stdio block in `librechat.yaml`.
  The server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. One process is shared by every chat. A missing config fails closed.
- [Open WebUI](integrations/open-webui.md) — mcpo in front of the stdio
  server. Open WebUI adds the bridge as an OpenAPI tool server. The Knolo
  process does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. Bind mcpo to localhost and set an API key. A missing config fails
  closed.
- [Kimi Code](integrations/kimi-code.md) — a `mcpServers.knolo` entry in
  `~/.kimi-code/mcp.json` or `.kimi-code/mcp.json` for Kimi Code CLI. The
  server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. A missing config fails closed.
- [OpenHands](integrations/openhands.md) — a local stdio server for OpenHands.
  The server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. The config and the pinned image must be readable inside the sandbox.
- [Gemini CLI and Antigravity CLI](integrations/gemini-cli.md) — a local stdio
  server for Gemini CLI and Antigravity CLI. The server does not listen on a
  port. `@knolo/mcp@0.2.7` is the published command. A missing config fails
  closed.
- [Zed](integrations/zed.md) — a local stdio server for Zed. The server does
  not listen on a port. `@knolo/mcp@0.2.7` is the published command. A missing
  config fails closed.
- [Warp](integrations/warp.md) — a local stdio server for Warp. The server does
  not listen on a port. `@knolo/mcp@0.2.7` is the published command. A missing
  config fails closed.
- [Vercel AI SDK](integrations/ai-sdk.md) — `@knolo/ai-sdk` tools over
  `@knolo/tools`. Knolo does not call a model. A search returns a query
  receipt. `SATISFIED` means evidence requirements were met.
  `@knolo/ai-sdk@0.1.3` is published. `@knolo/ai-sdk@0.1.0` does not include the KITE host tools.
- [Mastra](integrations/mastra.md) — `@knolo/mastra` tools over
  `@knolo/tools`. Knolo does not call a model. A search returns a query
  receipt. `SATISFIED` means evidence requirements were met.
  `@knolo/mastra@0.1.3` is published. `@knolo/mastra@0.1.0` does not include the KITE host tools.
- [n8n](integrations/n8n.md) — `n8n-nodes-knolo` search, get, verify,
  status, KAR, and Cortex for a pinned Knowledge Image. Knolo does not call a model. A search
  returns a query receipt. A receipt is an integrity check. `SATISFIED`
  is not a search result. `n8n-nodes-knolo@0.1.2` is on npm. `n8n-nodes-knolo@0.1.0` is search, get, and verify.
- [Mistral Vibe](integrations/mistral-vibe.md) — a `[[mcp_servers]]` entry in
  `~/.vibe/config.toml` or `.vibe/config.toml` for the Mistral Vibe CLI. The
  server does not listen on a port. `@knolo/mcp@0.2.7` is the published
  command. A missing config fails closed.
- [Box](box/README.md) — pinned V5 images of skills, opted-in notes, private
  memory, and capped session text on a Grok Bot computer. `@knolo/box` starts
  the existing read-only MCP server in one process. npm `latest` is `0.1.4`
  and includes `export`. `0.1.1` includes `ensure-fresh` and has no `export`
  command. This tree is `0.1.4`.

Architecture sources, future-version specifications, and internal planning
records are kept local and are not part of the public repository. The
normative implementation contracts are the KIPs under `../spec/`.

## Current release boundary

The current `@knolo/core` package in this repository is 6.2.8. V6 adds KAR on
the V5 Knowledge Image: deterministic images, verification, migration,
bounded runtime features, diagnostics, and a read-only Studio management
snapshot remain. 6.1.0 adds offline composition and attestation. 6.2.0 adds
Knolo Cortex. Published `@knolo/core` is `6.2.8`. This tree's core package
file is `6.2.8`. `@knolo/tools` `0.2.5`
depends on `@knolo/core` `^6.2.3`. `@knolo/tools@0.2.1` has no KITE evaluate or verify tools. This tree's `@knolo/mcp` is `0.2.7`.
npm `latest` for MCP is `0.2.7`. `@knolo/mcp@0.2.3` has no KITE tools. This tree's
`@knolo/cli` package file is `6.2.14` and depends on `@knolo/core` `^6.2.3` and `@knolo/exchange` `^0.1.1`.
npm `latest` for the CLI is `6.2.14`. `6.2.10` includes `knolo persona`, `knolo ask`, and `knolo compose`. `6.2.11` adds `knolo receipt export`, `knolo receipt verify`, `knolo receipt cite`, and `knolo outdated`. `@knolo/cli@6.2.8` has no `ask.mjs` and no `--category`. It includes `knolo kite`, `knolo research verify`, and `knolo exchange relay`. `@knolo/cli@6.2.7` does not include research verify or the relay. `@knolo/cli@6.2.5` does not include `knolo kite`. npm `latest` for `@knolo/exchange` is `0.1.3`. `@knolo/exchange@0.1.0` has no relay. `@knolo/langchain`, `@knolo/llamaindex`,
`@knolo/semantic-ollama`, `create-knolo-app`, and `@knolo/reflex` stay on
`@knolo/core` `^6.0.0`. `@knolo/ai-sdk@0.1.3` depends on `@knolo/core` `^6.2.3`
and `@knolo/tools` `^0.2.2`. `@knolo/mastra` `0.1.3` is published and
depends on `@knolo/core` `^6.2.3` and `@knolo/tools` `^0.2.2`.
`@knolo/openai-agents` `0.1.3` is published and depends on
`@knolo/core` `^6.2.3` and `@knolo/tools` `^0.2.2`. V4 retrieval
APIs remain compatible. Rust and ICP stay 5.5.1. Rust evaluates public KAR V5
and replays a KITE certificate. Python is 5.6.0 and does the same. Neither
implements Cortex or composition. ICP does not implement KAR, Cortex, or
composition.
Bundled Domain Packs are `review-required`. Networking,
credentials, model execution, external side effects, and UI presentation
remain host responsibilities.
