package org.example.knolo;

import java.util.List;
import java.util.Map;
import java.util.Objects;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.json.McpJsonDefaults;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import org.springframework.ai.document.Document;
import org.springframework.ai.rag.Query;
import org.springframework.ai.rag.retrieval.search.DocumentRetriever;

/** One pinned Knolo mount. The host initializes and closes the shared MCP client. */
public final class KnoloDocumentRetriever implements DocumentRetriever {
    private final McpSyncClient client;
    private final String imageId;
    private final String stateRoot;
    private final int limit;

    public KnoloDocumentRetriever(McpSyncClient client, String imageId, String stateRoot, int limit) {
        this.client = Objects.requireNonNull(client);
        if (imageId.isBlank() || !stateRoot.matches("sha256-[a-f0-9]{64}") || limit < 1) {
            throw new IllegalArgumentException("A mount, state root and positive limit are required");
        }
        this.imageId = imageId;
        this.stateRoot = stateRoot;
        this.limit = limit;
    }

    @Override
    public List<Document> retrieve(Query query) {
        return retrieveWithReceipt(query).documents();
    }

    /** Keeps the receipt even when there is no Document to carry metadata. */
    public Retrieval retrieveWithReceipt(Query query) {
        // Never forward history, caller identity or mount overrides from Query.context().
        var result = client.callTool(CallToolRequest.builder("knolo_search").arguments(Map.of(
                "query", query.text(), "imageIds", List.of(imageId), "limit", limit)).build());
        if (Boolean.TRUE.equals(result.isError()) || result.structuredContent() == null) {
            throw new IllegalStateException("knolo_search failed or returned no structured result");
        }
        Search search = McpJsonDefaults.getMapper().convertValue(result.structuredContent(), Search.class);
        if (search.version() != 1 || search.hits() == null || search.hits().size() > limit
                || search.receipts() == null || search.receipts().size() != 1) {
            throw new IllegalStateException("Expected a single-mount knolo_search v1 result");
        }
        Receipt receipt = search.receipts().get(0);
        if (!imageId.equals(receipt.imageId()) || !stateRoot.equals(receipt.stateRoot())
                || receipt.receiptId() == null || !receipt.receiptId().matches("qr_[a-f0-9]{24}")) {
            throw new IllegalStateException("Expected a receipt for the pinned mount");
        }
        return new Retrieval(search.hits().stream().map(hit -> hit.document(receipt)).toList(),
                receipt.receiptId(), receipt.match());
    }

    public record Retrieval(List<Document> documents, String receiptId, String match) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record Search(int version, List<Hit> hits, List<Receipt> receipts) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record Receipt(String imageId, String stateRoot, String planRoot, String resultRoot,
                           String receiptId, String match) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record Hit(String imageId, String stateRoot, String planRoot, String resultRoot,
                       String receiptId, String match, String objectId, String kind, String excerpt,
                       int start, int end) {
        Document document(Receipt expected) {
            if (!expected.equals(new Receipt(imageId, stateRoot, planRoot, resultRoot, receiptId, match))) {
                throw new IllegalStateException("Hit does not match the search receipt");
            }
            // A repeated query gets a fresh receipt, but refers to the same evidence.
            return new Document(stateRoot + ":" + objectId, excerpt, Map.of(
                    "imageId", imageId, "objectId", objectId, "kind", kind,
                    "start", start, "end", end, "stateRoot", stateRoot,
                    "planRoot", planRoot, "resultRoot", resultRoot, "receiptId", receiptId, "match", match));
        }
    }
}
