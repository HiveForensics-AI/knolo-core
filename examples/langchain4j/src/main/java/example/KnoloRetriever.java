package example;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.langchain4j.agent.tool.ToolExecutionRequest;
import dev.langchain4j.data.document.Metadata;
import dev.langchain4j.data.segment.TextSegment;
import dev.langchain4j.mcp.client.McpClient;
import dev.langchain4j.rag.content.Content;
import dev.langchain4j.rag.content.retriever.ContentRetriever;
import dev.langchain4j.rag.query.Query;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Retrieve all-term excerpts from one expected revision. The caller owns the MCP client. */
public record KnoloRetriever(McpClient client, String imageId, String stateRoot, int limit)
        implements ContentRetriever {
    private static final ObjectMapper JSON = new ObjectMapper();

    public KnoloRetriever {
        Objects.requireNonNull(client);
        if (imageId.isBlank() || !stateRoot.matches("sha256-[0-9a-f]{64}") || limit < 1) {
            throw new IllegalArgumentException("Expected an image ID, pinned root and positive limit");
        }
    }

    @Override
    public List<Content> retrieve(Query query) {
        var result = call("knolo_search", Map.of(
                "imageIds", List.of(imageId), "query", query.text(), "limit", limit));
        var hits = result.path("hits");
        var receipts = result.path("receipts");
        if (!hits.isArray() || hits.size() > limit || !receipts.isArray() || receipts.size() != 1) {
            throw new IllegalStateException("Unexpected search response");
        }
        var receipt = receipts.get(0);
        checkMount(receipt);
        String receiptId = text(receipt, "receiptId");
        // Avoid broadening a timetable question if a stop name is missing.
        switch (text(receipt, "match")) {
            case "none", "partial", "any" -> { return List.of(); }
            case "all" -> { /* Use all-term hits only. */ }
            default -> throw new IllegalStateException("Unexpected match mode");
        }

        var contents = new ArrayList<Content>();
        for (var hit : hits) {
            checkMount(hit);
            if (!receiptId.equals(text(hit, "receiptId")) || !"all".equals(text(hit, "match"))) {
                throw new IllegalStateException("Hit disagrees with its receipt");
            }
            String objectId = text(hit, "objectId");
            int start = offset(hit, "start");
            int end = offset(hit, "end");
            if (start < 0 || end <= start) throw new IllegalStateException("Invalid excerpt range");
            // Re-read just the recorded bytes under the read policy at the search root.
            var read = call("knolo_get", Map.of(
                    "imageId", imageId, "stateRoot", stateRoot, "objectId", objectId,
                    "start", start, "end", end));
            checkMount(read);
            String excerpt = text(hit, "excerpt");
            if (!objectId.equals(text(read, "objectId")) || !excerpt.equals(text(read, "content"))
                    || offset(read, "start") != start || offset(read, "end") != end) {
                throw new IllegalStateException("Read disagrees with the search excerpt");
            }
            var citation = Metadata.from(Map.of(
                    "imageId", imageId, "stateRoot", stateRoot, "objectId", objectId,
                    "receiptId", receiptId, "start", start, "end", end));
            contents.add(Content.from(TextSegment.from(excerpt, citation)));
        }
        return List.copyOf(contents);
    }

    private void checkMount(JsonNode result) {
        if (!imageId.equals(text(result, "imageId")) || !stateRoot.equals(text(result, "stateRoot"))) {
            throw new IllegalStateException("Unexpected image or revision");
        }
    }

    private static int offset(JsonNode node, String name) {
        if (!node.path(name).isInt()) throw new IllegalStateException("Invalid offset " + name);
        return node.get(name).intValue();
    }

    private static String text(JsonNode node, String name) {
        String value = node.path(name).textValue();
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing " + name);
        return value;
    }

    private JsonNode call(String name, Map<String, ?> arguments) {
        try {
            var request = ToolExecutionRequest.builder()
                    .name(name).arguments(JSON.writeValueAsString(arguments)).build();
            var response = client.executeTool(request);
            if (response.isError()) throw new IllegalStateException(name + " failed");
            return JSON.readTree(response.resultText());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid JSON for " + name, e);
        }
    }
}
