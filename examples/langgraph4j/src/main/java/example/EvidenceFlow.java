package example;

import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.ServerParameters;
import io.modelcontextprotocol.client.transport.StdioClientTransport;
import io.modelcontextprotocol.json.McpJsonDefaults;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import org.bsc.langgraph4j.CompiledGraph;
import org.bsc.langgraph4j.GraphInput;
import org.bsc.langgraph4j.RunnableConfig;
import org.bsc.langgraph4j.StateGraph;
import org.bsc.langgraph4j.state.AgentState;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.bsc.langgraph4j.GraphDefinition.END;
import static org.bsc.langgraph4j.GraphDefinition.START;
import static org.bsc.langgraph4j.action.AsyncEdgeAction.edge_async;
import static org.bsc.langgraph4j.action.AsyncNodeAction.node_async;

/** The host selects a mount and a trusted revision. Only the query varies per invocation. */
public final class EvidenceFlow {
    @FunctionalInterface
    interface Tools {
        Map<?, ?> call(String tool, Map<String, Object> args) throws Exception;
    }

    private final Tools tools;
    private final String imageId;
    private final String root;
    private final CompiledGraph<AgentState> graph;

    public EvidenceFlow(McpSyncClient client, String imageId, String root) throws Exception {
        this(from(client), imageId, root);
    }

    /** Start a local MCP process from trusted host paths, without a shell. */
    public static McpSyncClient connect(String node, Path server, Path config) {
        requireUtf8();
        var params = ServerParameters.builder(node)
                .args(server.toAbsolutePath().normalize().toString(), "--config",
                        config.toAbsolutePath().normalize().toString())
                .build();
        var transport = new StdioClientTransport(params, McpJsonDefaults.getMapper());
        var client = McpClient.sync(transport).initializationTimeout(Duration.ofSeconds(20))
                .requestTimeout(Duration.ofSeconds(10)).build();
        try {
            client.initialize();
            return client;
        } catch (RuntimeException ex) {
            client.close();
            throw ex;
        }
    }

    private static void requireUtf8() {
        // StdioClientTransport 2.2.1 reads server output using the JVM default.
        if (!StandardCharsets.UTF_8.equals(Charset.defaultCharset())) {
            throw new IllegalStateException("Start this host with -Dfile.encoding=UTF-8");
        }
    }

    static Tools from(McpSyncClient client) {
        requireUtf8();
        return (name, args) -> {
            var reply = client.callTool(new CallToolRequest(name, args));
            if (Boolean.TRUE.equals(reply.isError()) ||
                    !(reply.structuredContent() instanceof Map<?, ?> result)) {
                throw new IllegalStateException("No structured success from " + name);
            }
            return result;
        };
    }

    EvidenceFlow(Tools tools, String imageId, String root) throws Exception {
        this.tools = tools;
        this.imageId = imageId;
        this.root = root;
        graph = new StateGraph<>(AgentState::new)
                .addNode("inspect", node_async(s -> Map.of("decision", inspect())))
                .addNode("retrieve", node_async(s -> retrieve(s.<String>value("query").orElseThrow())))
                .addEdge(START, "inspect")
                .addConditionalEdges("inspect", edge_async(s ->
                        "ready".equals(s.data().get("decision")) ? "read" : "hold"),
                        Map.of("read", "retrieve", "hold", END))
                .addEdge("retrieve", END)
                .compile();
    }

    public Map<String, Object> run(String query) {
        return graph.invoke(GraphInput.args(Map.of("query", query)), RunnableConfig.empty())
                .orElseThrow().data();
    }

    private String inspect() throws Exception {
        var response = tools.call("knolo_verify", Map.of("imageId", imageId));
        var rows = list(response, "results");
        if (rows.size() != 1 || !(rows.get(0) instanceof Map<?, ?> row)
                || !imageId.equals(row.get("imageId")) || !Boolean.TRUE.equals(row.get("valid"))) {
            throw new IllegalStateException("Expected one verified mount");
        }
        if (!root.equals(row.get("stateRoot"))) return "revision-changed";
        if (Boolean.TRUE.equals(row.get("stale"))) return "rebuild";
        return Boolean.FALSE.equals(row.get("stale")) ? "ready" : "untracked";
    }

    private Map<String, Object> retrieve(String query) throws Exception {
        var found = tools.call("knolo_search", Map.of(
                "query", query, "imageIds", List.of(imageId), "limit", 2));
        var hits = list(found, "hits");
        if (hits.isEmpty()) return Map.of("decision", "no-match");
        if (hits.size() > 2 || !(hits.get(0) instanceof Map<?, ?> hit)) {
            throw new IllegalStateException("Unexpected search response");
        }
        if (!"all".equals(hit.get("match"))) return Map.of("decision", "no-match");
        // Several chunks can satisfy all the terms. Ranking alone is not a citation policy.
        if (hits.size() > 1) return Map.of("decision", "narrow-query");
        if (!imageId.equals(hit.get("imageId")) || !root.equals(hit.get("stateRoot"))) {
            return Map.of("decision", "revision-changed");
        }

        // Use the exact object and byte range returned by search. A Java String
        // offset is not an offset into a UTF-8 evidence object.
        Map<String, Object> range = Map.of("imageId", imageId, "stateRoot", root,
                "objectId", hit.get("objectId"), "start", hit.get("start"), "end", hit.get("end"));
        var read = tools.call("knolo_get", range);
        if (!read.entrySet().containsAll(range.entrySet())
                || !(read.get("content") instanceof String text) || !text.equals(hit.get("excerpt"))
                || !(hit.get("receiptId") instanceof String receipt) || receipt.isBlank()) {
            throw new IllegalStateException("Evidence did not match the search hit");
        }

        var receipts = list(found, "receipts");
        if (receipts.size() != 1 || !(receipts.get(0) instanceof Map<?, ?> row)
                || !receipt.equals(row.get("receiptId")) || !root.equals(row.get("stateRoot"))
                || !imageId.equals(row.get("imageId")) || !"all".equals(row.get("match"))) {
            throw new IllegalStateException("Expected a matching query receipt");
        }

        // Nothing provisional enters the graph state. The source can change
        // between the first inspection and the read, even with the same pin.
        String last = inspect();
        if (!"ready".equals(last)) return Map.of("decision", last);
        return Map.of("decision", "cite", "citation", range, "receiptId", receipt, "text", text);
    }

    private static List<?> list(Map<?, ?> response, String field) {
        if (response.get(field) instanceof List<?> items) return items;
        throw new IllegalStateException("Missing list: " + field);
    }
}
