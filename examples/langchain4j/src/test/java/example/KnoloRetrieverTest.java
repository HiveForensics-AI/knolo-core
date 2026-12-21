package example;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.langchain4j.agent.tool.ToolSpecification;
import dev.langchain4j.mcp.client.DefaultMcpClient;
import dev.langchain4j.mcp.client.McpApplicationErrorException;
import dev.langchain4j.mcp.client.transport.stdio.StdioMcpTransport;
import dev.langchain4j.rag.content.retriever.ContentRetriever;
import dev.langchain4j.rag.query.Query;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

class KnoloRetrieverTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @TempDir Path temp;

    @Test
    @Timeout(60)
    void retrieveAndReplay() throws Exception {
        Path root = temp.resolve("seasonal schedules");
        var fixture = node("fixture.mjs", root.toString());
        String config = fixture.get("config").asText();
        String server = fixture.get("server").asText();
        String cli = fixture.get("cli").asText();
        String winter = fixture.at("/roots/winter").asText();
        String summer = fixture.at("/roots/summer").asText();

        var transport = StdioMcpTransport.builder()
                .command(List.of("node", server, "--config", config)).build();
        try (var client = DefaultMcpClient.builder().transport(transport)
                .initializationTimeout(Duration.ofSeconds(10))
                .toolExecutionTimeout(Duration.ofSeconds(10)).build()) {
            var names = client.listTools().stream().map(ToolSpecification::name).toList();
            assertTrue(names.containsAll(List.of("knolo_search", "knolo_get", "knolo_status", "knolo_verify")));
            ContentRetriever active = new KnoloRetriever(client, "summer", summer, 2);
            var question = Query.from("harbor shuttle");
            var found = active.retrieve(question);
            assertEquals(1, found.size());
            var segment = found.get(0).textSegment();
            assertTrue(segment.text().contains("港口接驳车 departs at 18:37"));
            var citation = segment.metadata();
            assertEquals("summer", citation.getString("imageId"));
            assertEquals(summer, citation.getString("stateRoot"));
            assertEquals(0, citation.getInteger("start"));
            assertEquals(segment.text().getBytes(UTF_8).length,
                    citation.getInteger("end"));
            String id = citation.getString("receiptId");
            assertTrue(id.matches("qr_[a-f0-9]{24}"));

            // Both timetables contain the same terms but give different answers.
            var other = new KnoloRetriever(client, "winter", winter, 2);
            assertTrue(other.retrieve(question).get(0).textSegment().text().contains("07:42"));
            assertTrue(active.retrieve(Query.from("harbor zeppelin")).isEmpty());
            assertTrue(active.retrieve(Query.from("zeppelins")).isEmpty());
            assertTrue(active.retrieve(Query.from("harbor OR zeppelin")).isEmpty());
            var stale = new KnoloRetriever(client, "summer", winter, 2);
            var mismatch = assertThrows(IllegalStateException.class, () -> stale.retrieve(question));
            assertEquals("Unexpected image or revision", mismatch.getMessage());

            String bundle = root.resolve("answer.json").toString();
            node(cli, "receipt", "export", id, "--config", config, "--out", bundle);
            var replay = node(cli, "receipt", "verify", bundle, "--pack", root.resolve("summer.v5").toString());
            assertTrue(replay.path("ok").asBoolean());
            var receipt = JSON.readTree(Path.of(bundle).toFile()).path("receipt");
            assertEquals(id, receipt.path("receiptId").asText());
            assertEquals(citation.getString("objectId"), receipt.at("/returned/0/objectId").asText());
            assertEquals(citation.getInteger("end"), receipt.at("/returned/0/end").intValue());

            // An unavailable audit directory must not masquerade as an empty result.
            Files.move(root.resolve("audit"), root.resolve("saved receipts"));
            Files.writeString(root.resolve("audit"), "a regular file");
            var failed = assertThrows(McpApplicationErrorException.class, () -> active.retrieve(question));
            assertTrue(failed.getMessage().contains("AUDIT_UNAVAILABLE"));
        }
    }

    private JsonNode node(String... args) throws Exception {
        var command = new ArrayList<>(List.of("node"));
        command.addAll(List.of(args));
        var output = Files.createTempFile(temp, "result", ".json").toFile();
        var process = new ProcessBuilder(command).redirectOutput(output)
                .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        try {
            assertTrue(process.waitFor(10, TimeUnit.SECONDS), "Node command timed out");
            assertEquals(0, process.exitValue());
            return JSON.readTree(output);
        } finally {
            process.destroyForcibly();
        }
    }
}
