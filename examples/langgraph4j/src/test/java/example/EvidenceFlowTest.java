package example;

import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.json.McpJsonDefaults;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

@Timeout(45)
class EvidenceFlowTest {
    private static final String NODE = System.getenv().getOrDefault("KNOLO_NODE", "node");
    private static final String QUERY = "ceramic pickup";
    private static final String NOTICE = "陶艺工作室 · Ceramic pickup opens at ";
    private static final String CONFIG = "knolo-mcp.json";

    @TempDir Path tmp;
    private Path home, notice;
    private String pin;

    @BeforeEach
    void prepare() throws Exception {
        home = tmp.resolve("studio files (一)");
        notice = Files.createDirectories(home.resolve("source")).resolve("hours.md");
        Files.writeString(notice, NOTICE + "09:30.");
        pin = build();
    }

    private String build() throws Exception {
        Process process = new ProcessBuilder(NODE, "prepare.mjs", home.toString())
                .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        try {
            assertTrue(process.waitFor(15, TimeUnit.SECONDS), "Box build timeout");
            assertEquals(0, process.exitValue());
            String root = process.inputReader().readLine();
            assertNotNull(root);
            assertTrue(root.startsWith("sha256-"), root);
            return root;
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }

    private McpSyncClient connect(String file) {
        var server = Path.of("../../packages/mcp/bin/knolo-mcp.mjs");
        return EvidenceFlow.connect(NODE, server, home.resolve("box").resolve(file));
    }

    private static void assertHeld(Map<String, Object> result, String reason) {
        assertEquals(Map.of("query", QUERY, "decision", reason), result);
    }

    @Test
    void freshEvidenceMatchesThePersistedReceipt() throws Exception {
        try (var client = connect(CONFIG)) {
            var flow = new EvidenceFlow(client, "files", pin);
            var result = flow.run(QUERY);
            assertEquals("cite", result.get("decision"));
            assertEquals("source: source/hours.md\nlocator: lines 1-1\n\n" + NOTICE + "09:30.",
                    result.get("text"));
            String id = (String) result.get("receiptId");
            assertTrue(id.matches("qr_[0-9a-f]{24}"));
            var receipt = McpJsonDefaults.getMapper().readValue(
                    Files.readAllBytes(home.resolve("box/audit/" + id + ".json")), Map.class);
            assertEquals(id, receipt.get("receiptId"));
            assertEquals(QUERY, receipt.get("query"));
            assertEquals(pin, receipt.get("stateRoot"));
            assertEquals("files", receipt.get("imageId"));
            var citation = (Map<?, ?>) result.get("citation");
            assertEquals(result.get("text").toString().getBytes(StandardCharsets.UTF_8).length,
                    ((Number) citation.get("end")).intValue() - ((Number) citation.get("start")).intValue());
            assertEquals(pin, citation.get("stateRoot"));
            assertEquals("files", citation.get("imageId"));
            assertEquals(List.of(Map.of("objectId", citation.get("objectId"),
                    "start", citation.get("start"), "end", citation.get("end"))), receipt.get("returned"));
        }
    }

    @Test
    void aValidButOutdatedPinDoesNotTriggerRetrieval() throws Exception {
        try (var client = connect(CONFIG)) {
            var tools = EvidenceFlow.from(client);
            var calls = new ArrayList<String>();
            var flow = new EvidenceFlow((name, args) -> {
                calls.add(name);
                return tools.call(name, args);
            }, "files", pin);
            Files.writeString(notice, NOTICE + "11:45.");
            var verification = tools.call("knolo_verify", Map.of("imageId", "files"));
            var row = (Map<?, ?>) ((List<?>) verification.get("results")).get(0);
            assertEquals(true, row.get("valid"));
            assertEquals(true, row.get("stale"));
            assertHeld(flow.run(QUERY), "rebuild");
            assertEquals(List.of("knolo_verify"), calls);
        }

        String replacement = build();
        assertNotEquals(pin, replacement);
        try (var client = connect(CONFIG)) {
            assertHeld(new EvidenceFlow(client, "files", pin).run(QUERY), "revision-changed");
            var result = new EvidenceFlow(client, "files", replacement).run(QUERY);
            assertEquals("cite", result.get("decision"));
            assertTrue(result.get("text").toString().endsWith(NOTICE + "11:45."));
        }
    }

    @Test
    void editAfterReadingSuppressesTheProvisionalExcerpt() throws Exception {
        try (var client = connect(CONFIG)) {
            var tools = EvidenceFlow.from(client);
            var calls = new ArrayList<String>();
            var flow = new EvidenceFlow((name, args) -> {
                calls.add(name);
                var response = tools.call(name, args);
                if ("knolo_get".equals(name)) Files.writeString(notice, NOTICE + "11:45.");
                return response;
            }, "files", pin);
            assertHeld(flow.run(QUERY), "rebuild");
            assertEquals(List.of("knolo_verify", "knolo_search", "knolo_get", "knolo_verify"), calls);
        }
    }

    @Test
    void absentFreshnessIsNotAnAffirmativeCheck() throws Exception {
        try (var client = connect("untracked.json")) {
            assertHeld(new EvidenceFlow(client, "files", pin).run(QUERY), "untracked");
        }
    }

    @Test
    void twoCompleteMatchesNeedAMoreSpecificQuery() throws Exception {
        Files.writeString(notice.resolveSibling("weekend.md"), "Saturday ceramic pickup opens at 12:00.");
        String updated = build();
        try (var client = connect(CONFIG)) {
            var tools = EvidenceFlow.from(client);
            var calls = new ArrayList<String>();
            var flow = new EvidenceFlow((name, args) -> {
                calls.add(name);
                return tools.call(name, args);
            }, "files", updated);
            assertHeld(flow.run(QUERY), "narrow-query");
            assertEquals(List.of("knolo_verify", "knolo_search"), calls);
            var result = flow.run("Saturday ceramic pickup");
            assertEquals("cite", result.get("decision"));
            assertTrue(result.get("text").toString().endsWith("Saturday ceramic pickup opens at 12:00."));
        }
    }

    @Test
    void partialAndMissingHitsCannotReusePriorEvidence() throws Exception {
        try (var client = connect(CONFIG)) {
            var flow = new EvidenceFlow(client, "files", pin);
            assertEquals("cite", flow.run(QUERY).get("decision"));
            for (var query : List.of("ceramic telescope", "telescope")) {
                assertEquals(Map.of("decision", "no-match", "query", query), flow.run(query));
            }
        }
    }
}
