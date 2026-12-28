# LangChain4j

Use a pinned Knolo Knowledge Image as a Java retrieval source. The
[working example](../../examples/langchain4j/README.md) uses
`dev.langchain4j:langchain4j-mcp:1.25.0-beta35` with a local
`@knolo/mcp@0.2.5` server. It uses the
[LangChain4j MCP client](https://docs.langchain4j.dev/tutorials/mcp/)
directly and returns standard `Content` objects for a retrieval pipeline.

## Use the retriever in an application

Choose a mount ID and its expected `stateRoot` from an approved
[server configuration](../../packages/mcp/README.md). The mount's principal
needs query and read access to chunk objects. Set `server` to the absolute
path to `bin/knolo-mcp.mjs` inside the installed MCP package and `config` to
the absolute path to your configuration. Keep each argument separate.

```java
var transport = StdioMcpTransport.builder()
        .command(List.of("node", server, "--config", config)).build();
try (var client = DefaultMcpClient.builder().transport(transport)
        .initializationTimeout(Duration.ofSeconds(10))
        .toolExecutionTimeout(Duration.ofSeconds(10)).build()) {
    ContentRetriever retriever = new KnoloRetriever(client, "summer", summerRoot, 2);
    for (var item : retriever.retrieve(Query.from("harbor shuttle"))) {
        var segment = item.textSegment();
        System.out.println(segment.metadata().getString("receiptId"));
    }
}
```

Keep the client open for the lifetime of the retriever. The example uses
one `knolo_search` call per request and one `knolo_get` per accepted hit.
It requests a single image and checks the returned revision. It returns
an empty list for partial, explicit OR and no-match results. This is a
deliberate choice for the timetable example. A tool error or changed
revision interrupts retrieval, so the application can report a failed
lookup separately from an absent route.

Each `TextSegment` carries `imageId`, `stateRoot`, `objectId`, `receiptId`,
`start` and `end` in its metadata. The offsets refer to UTF-8 bytes. A
search excerpt can be shorter than the full object. The retriever reads
that same range at the same root and compares the returned text.

## Replay a lookup

Retain the receipt ID with the selected evidence. The
[portable receipt guide](../guides/receipt-bundle.md) explains how to
export the local record before retention removes it and verify it against
the pinned image. A receipt checks integrity. It does not establish that
the timetable is correct. Exported receipts can include the original
question, even with caller redaction.
