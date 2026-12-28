import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preflight } from './preflight.mjs';

const root = fileURLToPath(
  new URL('../windows-node-ci-pack/verification/', import.meta.url)
);
export const raw = readFileSync(join(root, 'search.receipt.json'));
const { pack, bundleSha256 } = JSON.parse(
  readFileSync(join(root, 'search.cite.json'))
);
const mount = {
  id: 'skills',
  agents: ['receiver'],
  principal: 'box:reader',
  path: join(root, 'skills.v5'),
  policyPath: join(root, 'policy.json'),
  sha256: pack.byteSha256,
  stateRoot: pack.stateRoot,
};
export const config = {
  agentId: 'receiver',
  auditDir: join(tmpdir(), 'unused-by-preflight'),
  mounts: [mount],
  maxHits: 2,
  maxExcerptBytes: 256,
};
export const review = {
  host: 'mcp',
  mount: mount.id,
  bundleSha256,
  limit: 3,
  probe: { limit: 6, maxHits: 6, maxExcerptBytes: 512 },
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, cause, check] = JSON.parse(raw).receipt.returned;
  const task = {
    ...review,
    host: process.argv[2] ?? review.host,
    need: [
      { ...cause, start: 197, byRank: 2 },
      { ...check, start: 155, end: 244, byRank: 3 },
    ],
  };
  const { report } = await preflight(config, raw, task);
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(
    report.current.ranges.map((row) => row.status),
    ['short', 'absent']
  );
  assert.equal(report.current.ranges[0].missingBytes, 57);
  assert.deepEqual(report.verifiedChanges, {
    request: {},
    config: { maxHits: 3, maxExcerptBytes: 313 },
  });
  // Try the proposed edits in a separate client with probing turned off.
  const changes = report.verifiedChanges;
  const followUp = await preflight({ ...config, ...changes.config }, raw, {
    ...task,
    ...changes.request,
    probe: undefined,
  });
  assert.equal(followUp.report.current.covered, true);
}
