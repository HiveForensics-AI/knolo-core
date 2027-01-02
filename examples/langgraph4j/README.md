# LangGraph4j with a local Knolo image

A ceramics studio moves Friday pickup from 09:30 to 11:45. The old image still
passes verification. Should an agent quote it? This
[LangGraph4j](https://github.com/langgraph4j/langgraph4j) example asks Knolo
about the source files before retrieval and again after reading the evidence.

The [graph](src/main/java/example/EvidenceFlow.java) uses the
[Java MCP SDK](https://github.com/modelcontextprotocol/java-sdk) over stdio.
The host chooses the image id, the approved state root and the config. The
caller supplies only the query.

## Run the six tests

Use JDK 17+, Maven 3.9+, Node.js 20+ and npm. Run from the repository root.
The first install and Maven run need access to their package registries.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
mvn -f examples/langgraph4j/pom.xml test
```

Repeat the last command with `-o` to use the Maven cache. There are no model
calls, API keys or HTTP listeners. If Node is off PATH, set `KNOLO_NODE` to
the absolute path of the Node executable. The tests use the checkout's
`@knolo/box` and `@knolo/mcp`, with no changes to the Node workspaces.

[JUnit](src/test/java/example/EvidenceFlowTest.java) writes synthetic notices
under a temporary path containing spaces and Chinese characters.
[prepare.mjs](prepare.mjs) indexes just that folder as the Box `files` scope.
The tests start real MCP processes and check the following cases.

- A fresh result agrees with the saved query receipt's id, revision, object
  and byte range. The excerpt includes Chinese text.
- An edit leaves the old pin valid and makes its sources stale. The graph
  skips search. After rebuilding, the host must select the new revision
  before the graph can cite the new hours.
- An edit immediately after `knolo_get` suppresses the provisional text.
- A mount without source tracking yields `untracked`.
- Two complete hits prompt a narrower query. Adding “Saturday” selects the
  weekend notice.
- Neither partial nor missing hits reuse a prior successful result.

## Use the graph in a host

Start the Java host with `-Dfile.encoding=UTF-8` on systems with another
default charset. The pinned SDK's stdio reader uses the JVM default. The
test JVM already sets it. Pass trusted local paths as separate arguments.

```java
// EvidenceFlow is in package example. server and config are java.nio.file.Path values.
// approvedRoot comes from the host's selected pins.json entry for "files".
try (var client = EvidenceFlow.connect("node", server, config)) {
    var flow = new EvidenceFlow(client, "files", approvedRoot);
    var result = flow.run("Saturday ceramic pickup");
    if ("cite".equals(result.get("decision"))) {
        System.out.println(result.get("text"));
        System.out.println(result.get("citation"));
        System.out.println(result.get("receiptId"));
    }
}
```

Use the local [MCP entry point](../../packages/mcp/bin/knolo-mcp.mjs) for
`server`. For `config`, use the [Box](../../docs/box/README.md) output
`knolo-mcp.json` with source tracking, automatic rebuild disabled and
`maxHits` of at least two. A one-hit server cap would conceal ambiguity.

| Decision           | Action                                                                          |
| ------------------ | ------------------------------------------------------------------------------- |
| `rebuild`          | Refresh the source image before retrying.                                       |
| `untracked`        | Configure Box source tracking. Missing freshness information is inconclusive.   |
| `revision-changed` | Review the new pin before selecting the revision.                               |
| `no-match`         | Revise the question. No hit matched all retained search terms.                  |
| `narrow-query`     | Add a distinguishing term. Two returned hits matched all terms.                 |
| `cite`             | Return the excerpt, image id, root, object id, byte range and query receipt id. |

The graph's conditional edge ends the run before search unless the requested
mount verifies at the selected root with `stale: false`. Search requests up
to two hits from that mount. One complete match proceeds to `knolo_get`.
Only after checking the returned range, content, receipt and final
`knolo_verify` result does the graph put evidence into its output state.
MCP errors propagate to the host. A search can leave an audit receipt even
when the final check withholds the excerpt.

These checks observe two points in time. Files can still change afterward.
A matching pin and a query receipt establish which evidence the agent read.
They do not establish the truth of the notice.
