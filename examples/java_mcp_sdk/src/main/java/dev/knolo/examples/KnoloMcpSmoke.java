package dev.knolo.examples;

import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.ServerParameters;
import io.modelcontextprotocol.client.transport.StdioClientTransport;
import io.modelcontextprotocol.json.McpJsonDefaults;
import io.modelcontextprotocol.json.McpJsonMapper;
import io.modelcontextprotocol.json.TypeRef;
import io.modelcontextprotocol.spec.McpSchema;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import reactor.core.scheduler.Schedulers;

public final class KnoloMcpSmoke {
  private static final List<String> EXPECTED_TOOLS =
      List.of("knolo_get", "knolo_search", "knolo_status", "knolo_verify");
  private static final McpJsonMapper JSON = McpJsonDefaults.getMapper();
  private static final TypeRef<Map<String, Object>> MAP_TYPE = new TypeRef<>() {};
  private static final TypeRef<List<String>> STRING_LIST_TYPE = new TypeRef<>() {};

  private KnoloMcpSmoke() {}

  private static Path mcpConfigPath() {
    String raw = System.getenv("KNOLO_MCP_CONFIG");
    if (raw == null || raw.isBlank()) {
      throw new IllegalStateException("Set KNOLO_MCP_CONFIG to a knolo-mcp.json file.");
    }
    return Path.of(raw.trim());
  }

  private static ServerParameters serverParameters(Path configPath) throws IOException {
    String command = System.getenv("KNOLO_MCP_COMMAND");
    if (command == null || command.isBlank()) {
      command = "npx";
    } else {
      command = command.trim();
    }

    String rawArgs = System.getenv("KNOLO_MCP_ARGS");
    List<String> args = new ArrayList<>();
    if (rawArgs != null && !rawArgs.isBlank()) {
      List<String> parsed = JSON.readValue(rawArgs, STRING_LIST_TYPE);
      if (parsed == null) {
        throw new IllegalArgumentException("KNOLO_MCP_ARGS must be a JSON string array.");
      }
      args.addAll(parsed);
    } else {
      args.add("-y");
      args.add("@knolo/mcp@0.2.5");
    }
    args.add("--config");
    args.add(configPath.toString());

    return ServerParameters.builder(command).args(args).build();
  }

  // McpSyncClient.close() initiates asynchronous shutdown. Wait for the
  // stdio child to exit before deleting its config or stopping Reactor.
  private record Connection(McpSyncClient client) implements AutoCloseable {
    @Override
    public void close() {
      if (!client.closeGracefully()) {
        throw new IllegalStateException("Timed out closing the MCP client");
      }
    }
  }

  private static Connection connectClient(Path configPath, String clientName)
      throws IOException {
    StdioClientTransport transport =
        new StdioClientTransport(serverParameters(configPath), JSON);
    McpSyncClient client =
        McpClient.sync(transport)
            .clientInfo(new McpSchema.Implementation(clientName, "1.0.0"))
            .requestTimeout(Duration.ofSeconds(30))
            .build();
    try {
      client.initialize();
      return new Connection(client);
    } catch (RuntimeException failure) {
      client.closeGracefully();
      throw failure;
    }
  }

  private static String extractText(McpSchema.CallToolResult result) {
    if (result == null || result.content() == null) {
      return "";
    }
    StringBuilder out = new StringBuilder();
    for (McpSchema.Content item : result.content()) {
      if (item instanceof McpSchema.TextContent text) {
        if (!out.isEmpty()) {
          out.append('\n');
        }
        out.append(text.text());
      }
    }
    return out.toString();
  }

  private static Map<String, Object> parseToolJson(
      McpSchema.CallToolResult result, String toolName) throws IOException {
    String text = extractText(result);
    if (Boolean.TRUE.equals(result.isError())) {
      throw new IllegalStateException(toolName + " returned error: " + text);
    }
    Map<String, Object> data = JSON.readValue(text, MAP_TYPE);
    if (data == null) {
      throw new IllegalStateException(toolName + " returned null JSON payload.");
    }
    return data;
  }

  private static void deleteTree(Path root) {
    if (root == null || !Files.exists(root)) {
      return;
    }
    try (Stream<Path> walk = Files.walk(root)) {
      walk.sorted(Comparator.reverseOrder())
          .forEach(
              path -> {
                try {
                  Files.deleteIfExists(path);
                } catch (IOException ignored) {
                }
              });
    } catch (IOException ignored) {
    }
  }

  private static void assertAuditUnavailable(Path configPath) throws IOException {
    Path workDir = Files.createTempDirectory("knolo-java-mcp-audit-");
    try {
      Map<String, Object> cfg =
          new LinkedHashMap<>(JSON.readValue(Files.readAllBytes(configPath), MAP_TYPE));
      Path blocker = workDir.resolve("not-a-directory");
      Files.writeString(blocker, "blocked", StandardCharsets.UTF_8);
      cfg.put("auditDir", blocker.resolve("audit").toString());

      Path blockedConfig = workDir.resolve("knolo-mcp-blocked.json");
      Files.write(blockedConfig, JSON.writeValueAsBytes(cfg));

      String combined;
      try (Connection connection = connectClient(blockedConfig, "knolo-java-mcp-audit")) {
        McpSyncClient client = connection.client();
        try {
          McpSchema.CallToolResult res =
              client.callTool(
                  new McpSchema.CallToolRequest(
                      "knolo_search", Map.of("query", "refunds", "limit", 1)));
          combined = extractText(res);
        } catch (RuntimeException err) {
          combined = String.valueOf(err.getMessage());
        }
      }
      if (!combined.contains("AUDIT_UNAVAILABLE")) {
        throw new IllegalStateException("Expected AUDIT_UNAVAILABLE, got: " + combined);
      }
    } finally {
      deleteTree(workDir);
    }
  }

  @SuppressWarnings("unchecked")
  private static void run() throws IOException {
    Path configPath = mcpConfigPath();
    List<String> names;
    String objectId;
    String excerpt;
    String receiptId;

    try (Connection connection = connectClient(configPath, "knolo-java-mcp-smoke")) {
      McpSyncClient client = connection.client();
      McpSchema.ListToolsResult listed = client.listTools();
      names = new ArrayList<>();
      for (McpSchema.Tool tool : listed.tools()) {
        names.add(tool.name());
      }
      Collections.sort(names);
      if (!names.equals(EXPECTED_TOOLS)) {
        throw new IllegalStateException("Unexpected tools: " + names);
      }

      McpSchema.CallToolResult searchRes =
          client.callTool(
              new McpSchema.CallToolRequest(
                  "knolo_search", Map.of("query", "enterprise refunds", "limit", 4)));
      Map<String, Object> searchData = parseToolJson(searchRes, "knolo_search");
      List<Object> hits = (List<Object>) searchData.get("hits");
      if (hits == null || hits.size() != 1) {
        throw new IllegalStateException("Unexpected hits: " + searchData.get("hits"));
      }
      Map<String, Object> hit = (Map<String, Object>) hits.get(0);
      excerpt = String.valueOf(hit.getOrDefault("excerpt", ""));
      if (!excerpt.contains("Annual enterprise refunds")) {
        throw new IllegalStateException("Unexpected excerpt: " + excerpt);
      }
      String imageId = String.valueOf(hit.getOrDefault("imageId", ""));
      String stateRoot = String.valueOf(hit.getOrDefault("stateRoot", ""));
      objectId = String.valueOf(hit.getOrDefault("objectId", ""));
      if (imageId.isEmpty() || stateRoot.isEmpty() || objectId.isEmpty()) {
        throw new IllegalStateException("Missing hit identity fields: " + hit);
      }

      List<Object> receipts = (List<Object>) searchData.get("receipts");
      if (receipts == null || receipts.isEmpty()) {
        throw new IllegalStateException("Missing receipts in knolo_search response.");
      }
      Map<String, Object> firstReceipt = (Map<String, Object>) receipts.get(0);
      receiptId = String.valueOf(firstReceipt.getOrDefault("receiptId", ""));
      if (receiptId.isEmpty()) {
        throw new IllegalStateException("Missing receiptId in knolo_search response.");
      }

      Map<String, Object> cfg = JSON.readValue(Files.readAllBytes(configPath), MAP_TYPE);
      String auditDir = String.valueOf(cfg.getOrDefault("auditDir", ""));
      Path receiptPath = Path.of(auditDir).resolve(receiptId + ".json");
      Map<String, Object> receipt = JSON.readValue(Files.readAllBytes(receiptPath), MAP_TYPE);
      if (!"openclaw-knolo-query-v1".equals(receipt.get("version"))) {
        throw new IllegalStateException("Unexpected receipt version: " + receipt.get("version"));
      }

      McpSchema.CallToolResult getRes =
          client.callTool(
              new McpSchema.CallToolRequest(
                  "knolo_get",
                  Map.of("imageId", imageId, "stateRoot", stateRoot, "objectId", objectId)));
      Map<String, Object> getData = parseToolJson(getRes, "knolo_get");
      String content = String.valueOf(getData.getOrDefault("content", ""));
      if (!content.contains("Annual enterprise refunds")) {
        throw new IllegalStateException("Unexpected knolo_get content: " + content);
      }

      McpSchema.CallToolResult verifyRes =
          client.callTool(
              new McpSchema.CallToolRequest("knolo_verify", Map.of("imageId", imageId)));
      Map<String, Object> verifyData = parseToolJson(verifyRes, "knolo_verify");
      List<Object> results = (List<Object>) verifyData.get("results");
      if (results == null || results.size() != 1) {
        throw new IllegalStateException("Unexpected knolo_verify results: " + verifyData);
      }
      Map<String, Object> v0 = (Map<String, Object>) results.get(0);
      if (!imageId.equals(v0.get("imageId"))
          || !stateRoot.equals(v0.get("stateRoot"))
          || !Boolean.TRUE.equals(v0.get("valid"))) {
        throw new IllegalStateException("knolo_verify failed: " + v0);
      }
    }

    assertAuditUnavailable(configPath);

    Map<String, Object> summary = new LinkedHashMap<>();
    summary.put("tools", names);
    summary.put("objectId", objectId);
    summary.put("excerpt", excerpt);
    summary.put("receiptId", receiptId);
    summary.put("verified", true);
    summary.put("auditFailureChecked", true);
    summary.put("modelCalled", false);
    System.out.println(JSON.writeValueAsString(summary));
  }

  public static void main(String[] args) throws Exception {
    try {
      run();
    } finally {
      // Only the standalone smoke owns these pools. An embedded client must
      // leave shared Reactor schedulers under the host application's control.
      Schedulers.shutdownNow();
    }
  }
}
