/*
 * Example: mount a pinned Knolo Knowledge Image as read-only tools on a
 * JetBrains Koog AIAgent, using the Knolo MCP server over stdio.
 *
 * The Kotlin MCP client launches `npx -y @knolo/mcp@0.2.5 --config <abs path>`
 * as a child process (see `mcp.json` in this directory), then turns the
 * server's tools into a Koog `ToolRegistry`. No port is opened and no API key
 * is required. A missing or relative `--config` path fails closed.
 *
 * Not compiled in this repository. `kotlinc` is not part of the example
 * smoke test; `node examples/koog/smoke.mjs` verifies the stdio contract
 * that this snippet consumes.
 */
package com.example.knolo

import ai.koog.agents.core.agent.AIAgent
import ai.koog.agents.core.tools.ToolRegistry
import ai.koog.agents.mcp.McpToolRegistryProvider
import ai.koog.agents.mcp.defaultStdioTransport
import ai.koog.prompt.executor.clients.openai.OpenAILLMClient
import ai.koog.prompt.executor.llms.MultiLLMPromptExecutor
import ai.koog.prompt.executor.model.PromptExecutor
import java.io.File

// Absolute path to the Knolo MCP config that pins the Knowledge Image.
// Relative paths are rejected by the server; keep this absolute.
private const val KNOLO_MCP_CONFIG = "/absolute/path/to/knolo-mcp.json"

// Tools the server exposes without a `kar` block. All are read-only.
private val KNOLO_TOOLS = setOf(
    "knolo_status",
    "knolo_search",
    "knolo_get",
    "knolo_verify",
)

/**
 * Start `@knolo/mcp` over stdio and expose its tools as a Koog ToolRegistry.
 *
 * `defaultStdioTransport(process)` wires the child's stdin/stdout into the
 * MCP client. The process inherits stderr so server diagnostics stay visible;
 * nothing is written to Knolo's stdout except JSON-RPC frames.
 */
suspend fun knoloToolRegistry(): ToolRegistry {
    val process = ProcessBuilder(
        "npx",
        "-y",
        "@knolo/mcp@0.2.5",
        "--config",
        KNOLO_MCP_CONFIG,
    )
        .redirectErrorStream(false)
        .directory(File(System.getProperty("user.dir")))
        .start()

    val registry = McpToolRegistryProvider.fromTransport(
        transport = defaultStdioTransport(process),
        name = "knolo",
        version = "0.2.5",
    )

    // Fail loudly if the image did not mount: status reports the mounts the
    // caller is allowed to see. An empty list means the pin or policy denied
    // every mount.
    val status = registry.execute("knolo_status", emptyMap())
    require(status.contains("\"mounts\"")) { "knolo_status returned no mounts" }

    return registry
}

suspend fun main() {
    val registry = knoloToolRegistry()

    // Optional: keep only the read-only Knolo tools on the agent.
    val knoloOnly = ToolRegistry {
        tools(registry.tools.filter { it.name in KNOLO_TOOLS })
    }

    val executor = PromptExecutor(MultiLLMPromptExecutor(OpenAILLMClient()))

    val agent = AIAgent(
        promptExecutor = executor,
        llmModel = OpenAILLMClient.Models.Chat.Gpt4o,
        toolRegistry = knoloOnly,
        systemPrompt = """
            You answer from a pinned Knolo Knowledge Image only.
            Use knolo_search to find passages, knolo_get to read the evidence
            object behind a hit, and knolo_verify to check the image pin.
            Cite the objectId you read. If the image does not answer the
            question, say so instead of guessing.
        """.trimIndent(),
    )

    val answer = agent.run("What does the mounted image say about refunds?")
    println(answer)
}
