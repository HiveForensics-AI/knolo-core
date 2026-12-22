# @knolo/langchain

LangChain-style retrieval adapter for Knolo knowledge packs.

```bash
npm install @knolo/langchain @knolo/core
```

```js
import { KnoLoRetriever } from '@knolo/langchain';

const retriever = new KnoLoRetriever({
  packPath: './dist/knowledge.knolo',
  topK: 5,
});
const documents = await retriever.getRelevantDocuments('billing policy');
```

`packPath` loads a V4 pack through `@knolo/core/node`. See the core
[Node.js path and URL rules](../core/README.md#loading-v4-packs-in-nodejs) for
relative paths, Windows paths, file URLs, and loading errors. For browser or React
Native applications, pass an already mounted `pack` instead.

This package is `6.2.1` and depends on `@knolo/core` `^6.0.0`. It does not
implement composition or Cortex. The adapter preserves Knolo’s deterministic V4 retrieval
API. V5 Knowledge Image inspection, verification, migration, and runtime
management are exposed by [`@knolo/core`](https://www.npmjs.com/package/@knolo/core)
and [`@knolo/cli`](https://www.npmjs.com/package/@knolo/cli). Composition is
`@knolo/core/composition`. Cortex is `@knolo/core/cortex`. Published `@knolo/cli` is `6.2.13` and depends on `@knolo/core`
`^6.2.3` and `@knolo/exchange` `^0.1.1`. This tree's CLI package file is `6.2.13`. npm `latest` is `6.2.13`. `6.2.10` includes `knolo persona`, `knolo ask`, and `knolo compose`. `6.2.11` adds receipt export, receipt verify, receipt cite, and `knolo outdated`. `@knolo/cli@6.2.8` has no `ask.mjs` and no `--category`. It includes `knolo kite`, `knolo research verify`, and `knolo exchange relay`. `@knolo/cli@6.2.7` does not include research verify or the relay. `@knolo/cli@6.2.5` does not include `knolo kite`.

For a mounted V5 image, pass `image` (or a Node `imagePath`) to the retriever.
The adapter uses bounded V5 EQL search and includes the image state root, query
plan root, query result root, object ID, and compatibility marker in document
metadata. Use `pack`/`packPath` for V4 retrieval.

For V5 results, `namespace` comes from the object's metadata, and `source` is
its `docId`, `source`, or `path`, in that order. Each is `null` when the image
does not record it.

## License

Apache-2.0
