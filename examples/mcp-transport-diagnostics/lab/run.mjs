// Reproduce every documented fault and compare it with the recorded result.
// Usage: node lab/run.mjs [--write] [case-id ...]
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import { proofDir, readJson, repo, writeJson } from '../scripts/lib.mjs';
import { cases } from './cases.mjs';

const recordPath = path.join(proofDir, 'observations.json');
const CONCURRENCY = 6;

/** Run cases a few at a time. Each one owns its process, port and temp dir. */
export async function observe(ids = Object.keys(cases)) {
  const observed = {};
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        observed[id] = await cases[id]();
      }
    })
  );
  return Object.fromEntries(ids.map((id) => [id, observed[id]]));
}

export const recorded = () => readJson(recordPath).observations;

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const ids = args.filter((arg) => arg !== '--write');
  const unknown = ids.filter((id) => !Object.hasOwn(cases, id));
  if (unknown.length > 0 || (write && ids.length > 0)) {
    console.error(
      unknown.length > 0
        ? `Unknown case: ${unknown.join(', ')}`
        : '--write records every case. Do not name cases with it.'
    );
    process.exit(2);
  }
  const observed = await observe(ids.length > 0 ? ids : undefined);
  if (write) {
    const sdk = (name) =>
      readJson(
        path.join(
          repo,
          'node_modules/@modelcontextprotocol',
          name,
          'package.json'
        )
      ).version;
    writeJson(recordPath, {
      recordedWith: {
        '@modelcontextprotocol/client': sdk('client'),
        '@modelcontextprotocol/server': sdk('server'),
        '@knolo/mcp': readJson(path.join(repo, 'packages/mcp/package.json'))
          .version,
      },
      observations: observed,
    });
    console.log(`Recorded ${Object.keys(observed).length} cases.`);
  } else {
    const expected = recorded();
    let changed = 0;
    for (const [id, result] of Object.entries(observed)) {
      const same = isDeepStrictEqual(result, expected[id]);
      if (!same) changed += 1;
      console.log(`${same ? 'same   ' : 'CHANGED'} ${id}`);
      if (!same || ids.length > 0) console.log(JSON.stringify(result, null, 2));
    }
    if (changed > 0) process.exitCode = 1;
  }
}
