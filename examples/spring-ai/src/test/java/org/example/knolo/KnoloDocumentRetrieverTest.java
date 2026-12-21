package org.example.knolo;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.ServerParameters;
import io.modelcontextprotocol.client.transport.StdioClientTransport;
import io.modelcontextprotocol.json.McpJsonDefaults;
import io.modelcontextprotocol.json.McpJsonMapper;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import io.modelcontextprotocol.spec.McpSchema.Implementation;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.rag.Query;
import org.springframework.ai.rag.retrieval.search.DocumentRetriever;

import static org.junit.jupiter.api.Assertions.*;

class KnoloDocumentRetrieverTest {
    private static final Path ROOT = Path.of("../..").toAbsolutePath().normalize();
    private static final Path DEMO = ROOT.resolve("examples/glama");
    private static final Path IMAGE = DEMO.resolve("demo.v5");
    private static final String MOUNT = "glama-demo";
    private static final McpJsonMapper JSON = McpJsonDefaults.getMapper();

    @TempDir Path temp;
    private Path config;
    private Pins pins;
    private McpSyncClient client;
    private KnoloDocumentRetriever retriever;

    private record Pins(String sha256, String stateRoot) {}

    @BeforeEach
    void startServer() throws Exception {
        pins = JSON.readValue(Files.readString(DEMO.resolve("pins.json")), Pins.class);
        config = temp.resolve("local mount.json");
        var mount = Map.of("id", MOUNT, "path", IMAGE.toString(),
                "sha256", pins.sha256(), "stateRoot", pins.stateRoot(),
                "policyPath", DEMO.resolve("policy.json").toString(),
                "agents", List.of("spring-ai"), "principal", "mcp:reader");
        Files.writeString(config, JSON.writeValueAsString(Map.of(
                "agentId", "spring-ai", "auditDir", temp.resolve("audit").toString(),
                "maxExcerptBytes", 72, "mounts", List.of(mount))));

        var server = ServerParameters.builder("node")
                .args(ROOT.resolve("packages/mcp/bin/knolo-mcp.mjs").toString(), "--config", config.toString())
                .build();
        client = McpClient.sync(new StdioClientTransport(server, JSON))
                .clientInfo(Implementation.builder("knolo-spring-ai", "1.0").build())
                .requestTimeout(Duration.ofSeconds(15)).build();
        client.initialize();
        retriever = new KnoloDocumentRetriever(client, MOUNT, pins.stateRoot(), 3);
    }

    @AfterEach
    void close() {
        if (client != null) client.close();
    }

    @Test
    void retrievesTheSameByteRangeAndReplaysItsReceipt() throws Exception {
        Query query = Query.builder().text("enterprise refunds")
                .history(new UserMessage("private-history-marker"))
                .context(Map.of("imageIds", List.of("other"), "agentId", "private-context-marker")).build();
        DocumentRetriever spring = retriever;
        var docs = spring.retrieve(query);
        assertEquals(1, docs.size());
        var doc = docs.get(0);
        assertTrue(doc.getText().contains("Annual enterprise refunds are available within 30 days."));
        var meta = doc.getMetadata();
        assertEquals(MOUNT, meta.get("imageId"));
        assertEquals(pins.stateRoot(), meta.get("stateRoot"));
        assertEquals("all", meta.get("match"));
        assertEquals(72, meta.get("end"));

        var read = client.callTool(CallToolRequest.builder("knolo_get").arguments(Map.of(
                "imageId", meta.get("imageId"), "objectId", meta.get("objectId"),
                "stateRoot", meta.get("stateRoot"), "start", meta.get("start"), "end", meta.get("end"))).build());
        assertFalse(Boolean.TRUE.equals(read.isError()));
        assertEquals(doc.getText(), ((Map<?, ?>) read.structuredContent()).get("content"));

        String id = (String) meta.get("receiptId");
        String audit = Files.readString(temp.resolve("audit").resolve(id + ".json"));
        assertFalse(audit.contains("private-history-marker"));
        assertFalse(audit.contains("private-context-marker"));
        String bundle = temp.resolve("proof.json").toString();
        receipt("export", id, "--config", config.toString(), "--redact", "--out", bundle);
        var check = receipt("verify", bundle, "--pack", IMAGE.toString());
        assertEquals(true, check.get("ok"));
        assertEquals(true, check.get("redactedCaller"));
        assertEquals(id, check.get("receiptId"));
        assertEquals("record-and-replay", check.get("integrity"));
        var cite = receipt("cite", bundle, "--pack", IMAGE.toString());
        assertEquals("knolo-verified-answer-v1", cite.get("version"));
        assertEquals(Map.of("byteSha256", pins.sha256(), "stateRoot", pins.stateRoot()), cite.get("pack"));
    }

    @Test
    void marksPartialMatchesAndSeparatesEvidenceIdentityFromTheQuery() {
        var exact = retriever.retrieveWithReceipt(new Query("refunds"));
        var partial = retriever.retrieveWithReceipt(new Query("refunds unlistedgalaxy"));
        assertEquals("partial", partial.match());
        assertEquals("partial", partial.documents().get(0).getMetadata().get("match"));
        assertEquals(exact.documents().get(0).getId(), partial.documents().get(0).getId());
        assertNotEquals(exact.receiptId(), partial.receiptId());
    }

    @Test
    void keepsTheReceiptForAnEmptySearch() throws Exception {
        var result = retriever.retrieveWithReceipt(new Query("unlistedgalaxy"));
        assertEquals("none", result.match());
        assertTrue(result.documents().isEmpty());
        Path record = temp.resolve("audit").resolve(result.receiptId() + ".json");
        assertEquals(0, JSON.readValue(Files.readString(record), Map.class).get("hitCount"));
    }

    @Test
    void rejectsAnUnknownMountAndAChangedPinEvenWithoutHits() {
        var missing = new KnoloDocumentRetriever(client, "absent", pins.stateRoot(), 1);
        var stale = new KnoloDocumentRetriever(client, MOUNT, "sha256-" + "0".repeat(64), 1);
        Query query = new Query("unlistedgalaxy");
        assertThrows(IllegalStateException.class, () -> missing.retrieve(query));
        assertThrows(IllegalStateException.class, () -> stale.retrieve(query));
    }

    private Map<?, ?> receipt(String... args) throws Exception {
        var command = new ArrayList<>(List.of("node", ROOT.resolve("packages/cli/bin/knolo.mjs").toString(), "receipt"));
        command.addAll(List.of(args));
        Path log = temp.resolve(args[0] + ".log");
        var process = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.INHERIT)
                .redirectOutput(log.toFile()).start();
        if (!process.waitFor(20, TimeUnit.SECONDS)) {
            process.destroyForcibly();
            fail("Timed out running receipt " + args[0]);
        }
        String output = Files.readString(log);
        assertEquals(0, process.exitValue(), output);
        return JSON.readValue(output, Map.class);
    }
}
