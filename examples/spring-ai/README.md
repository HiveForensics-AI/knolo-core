# Spring AI retrieval over stdio

[KnoloDocumentRetriever](src/main/java/org/example/knolo/KnoloDocumentRetriever.java)
implements Spring AI's `DocumentRetriever`. One query calls `knolo_search` on
one pinned mount. Each Spring `Document` holds the authorized excerpt and the
coordinates needed to read it back. No model, vector store, API key or HTTP
listener is involved.

## Run the smoke test

Use Node 24.16+ with npm, JDK 21 and Maven 3.9+. From the repository root, run

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
mvn -f examples/spring-ai/pom.xml test
```

The first run downloads dependencies. With the packages built and Maven
dependencies cached, rerun the last command with `mvn -o` to test offline.
The Maven project is standalone. It adds no Java requirement to the npm build.

The [test](src/test/java/org/example/knolo/KnoloDocumentRetrieverTest.java)
starts the workspace MCP server using the [Glama fixture](../glama/README.md),
its byte digest, state root and read policy. It writes the config, audit
records and bundle under a temporary directory, then closes the client.
It checks that

- `enterprise refunds` returns one bounded excerpt. `knolo_get` reads the
  same bytes using the document metadata.
- The workspace CLI exports the receipt with `--redact`, verifies it against
  `demo.v5` with `record-and-replay`, and cites the same pack pin.
- A partial match keeps the same document ID as an exact search for that
  object, with its own match mode and receipt.
- A miss still returns a receipt. An unknown mount or a changed state root
  raises an error, even for a query that would return no documents.

## Use it in a host

Give the retriever an initialized Java SDK `McpSyncClient` connected to your
trusted Knolo server. The host owns the client's lifetime. Take the mount ID,
expected root and result limit from application configuration.

```java
var retriever = new KnoloDocumentRetriever(client, "glama-demo", expectedStateRoot, 3);
var result = retriever.retrieveWithReceipt(new Query("enterprise refunds"));
List<Document> sources = result.documents();
String receiptId = result.receiptId();
```

Pass the retriever itself wherever Spring AI accepts a `DocumentRetriever`.
Its `retrieve` method returns only the documents. Use `retrieveWithReceipt`
when you also need to audit empty searches. Choose one method per query,
since each call creates a fresh receipt.

- Results keep the server's order. The ID combines the state root and object
  ID. `Document.getText()` contains the excerpt. No similarity score is inferred.
- `imageId`, `objectId`, `stateRoot`, `start` and `end` are the arguments for
  `knolo_get`. The offsets are byte offsets. Metadata also carries `kind`,
  `receiptId`, `planRoot`, `resultRoot` and `match`.
- Check `result.match()` before using the evidence. Knolo can fall back to
  `partial` when only some terms match. For example, `refunds unlistedgalaxy`
  finds the refund policy without supporting the second term.
- Only the query text is forwarded from Spring's `Query`. The host controls
  the mount and the server enforces the policy. Query history and context
  never select the principal or change the search scope.

The adapter checks that hits refer to the returned receipt. For an independent
integrity check, [export and verify the bundle](../../docs/guides/receipt-bundle.md)
while the audit record is available. Redaction removes caller information
but retains the query text. Keep private questions local.
[A citation](../../docs/guides/verified-answer.md) covers the bundle and pack
pin. It cannot establish that an answer is true.
