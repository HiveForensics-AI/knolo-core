import { search, selectEvidence } from './evidence.mjs';

const [config, model, query] = process.argv.slice(2);
if (!config || !model || !query?.trim()) {
  throw new Error('Usage: node ask.mjs CONFIG LOCAL_MODEL "query"');
}
const data = await search(config, query);
const evidence = await selectEvidence(data, query, model);
console.log(JSON.stringify({ evidence }, null, 2));
