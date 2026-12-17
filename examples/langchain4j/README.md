# LangChain4j with two competing timetables

Both synthetic timetables mention the same harbor shuttle. The winter trip
leaves at 07:42 and the summer trip at 18:37. A Java application selects the
season and expected image revision before retrieval. The search text alone
cannot distinguish them.

[KnoloRetriever](src/main/java/example/KnoloRetriever.java) implements
LangChain4j's `ContentRetriever`. The [JUnit smoke](src/test/java/example/KnoloRetrieverTest.java)
starts a local MCP server over stdio using the LangChain4j SDK. It uses no
model, API key, network service or user data.

## Run from a checkout

Use JDK 21, Maven 3.9 and Node.js 22 with `node` on the Java process's PATH.
From the repository root, run

```sh
npm ci --ignore-scripts
npm run build
mvn -f examples/langchain4j/pom.xml test
```

## Run with published packages

Copy just this example directory outside the checkout. In that copy, run

```sh
npm install --prefix . --ignore-scripts --no-save --no-package-lock @knolo/core@6.2.6 @knolo/mcp@0.2.5 @knolo/cli@6.2.12
mvn test
```

The first installation fetches dependencies. With npm packages installed
and Maven dependencies cached, rerun offline with `mvn -o test`.
Expect one passing test with no failures, errors or skips.

The fixture creates two temporary V5 images, their pins and a read-only MCP
configuration. The test checks both departures, the bilingual excerpt's
UTF-8 byte offsets and an offline CLI replay of the summer receipt. It also
checks abstention on partial and empty matches, rejects a mismatched root
and makes the temporary audit directory unavailable to confirm that a tool
failure reaches the caller. JUnit removes the fixture after the test.

See [Use the retriever in an application](../../docs/integrations/langchain4j.md)
for client lifecycle, metadata and receipt handling.

Apache-2.0
