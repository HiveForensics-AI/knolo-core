// Official Kotlin MCP SDK (io.modelcontextprotocol:kotlin-sdk) stdio client
// connecting JVM/Kotlin agents to a pinned Knolo Knowledge Image via @knolo/mcp@0.2.6.

package ai.knolo.examples.kotlin

import io.modelcontextprotocol.kotlin.sdk.Implementation
import io.modelcontextprotocol.kotlin.sdk.client.Client
import io.modelcontextprotocol.kotlin.sdk.client.StdioClientTransport
import kotlinx.io.asSink
import kotlinx.io.asSource
import kotlinx.io.buffered
import java.nio.file.Paths

fun buildKnoloProcessCommand(knoloConfigPath: String): List<String> {
    require(Paths.get(knoloConfigPath).isAbsolute) {
        "knoloConfigPath must be absolute so @knolo/mcp fails closed"
    }
    return listOf("npx", "-y", "@knolo/mcp@0.2.6", "--config", knoloConfigPath)
}

suspend fun runKnoloSearch(knoloConfigPath: String, imageId: String, query: String): String {
    val cmd = buildKnoloProcessCommand(knoloConfigPath)
    val process = ProcessBuilder(cmd).redirectError(ProcessBuilder.Redirect.INHERIT).start()
    val transport = StdioClientTransport(
        input = process.inputStream.asSource().buffered(),
        output = process.outputStream.asSink().buffered(),
    )
    val client = Client(clientInfo = Implementation(name = "kotlin-knolo-client", version = "0.1.0"))
    try {
        client.connect(transport)
        val result = client.callTool(
            name = "knolo_search",
            arguments = mapOf("imageId" to imageId, "query" to query, "limit" to 3),
        )
        return result.toString()
    } finally {
        client.close()
        process.destroy()
    }
}
