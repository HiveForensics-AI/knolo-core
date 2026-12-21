import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { knoloMastraTools } from '../dist/index.js';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const no = (t, a) => assert.equal(t.inputSchema.safeParse(a).success, false);
const ceg =
  '{"format":"ceg-source-1","concepts":{"a":{}},"evidence":{"e":{"source":"p"}},"relations":[],"bindings":[{"concept":"a","evidence":"e","requirements":["r"]}],"requirements":["r"]}';

test('Mastra schemas reject nested own __proto__ keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'knolo-mastra-nproto-'));
  const f = (n) => join(dir, n);
  try {
    const policy = { version: 1, default: 'allow', rules: [] };
    const o = { kind: 'chunk', bytes: Buffer.from('a'), meta: { source: 'p' } };
    const img = createKnowledgeImageV5({ policy, objects: [o] });
    const { source } = parseCegSource(ceg);
    const { sidecar } = compileCegSource({ source, image: img.bytes });
    const grB = Buffer.from(JSON.stringify(sidecar));
    await writeFile(f('i'), img.bytes);
    await writeFile(f('p'), JSON.stringify(policy));
    await writeFile(f('g'), grB);
    const m1 = { id: 'p', path: f('i'), sha256: sha(img.bytes) };
    const m2 = { stateRoot: img.stateRoot, policyPath: f('p'), principal: 'r' };
    const kar = { graphPath: f('g'), graphSha256: sha(grB) };
    const m = { ...m1, ...m2, agents: ['mcp'], kite: {}, kar };
    const t = await knoloMastraTools({ auditDir: f('a'), mounts: [m] });
    const bad = JSON.parse('{"__proto__":{"x":1}}');
    const q = { mountId: 'p', proposition: 'a', plan: {} };
    const k = { mountId: 'p', contract: {}, rules: {} };
    for (const v of [{ nested: bad }, { items: [bad] }]) {
      const dos = { manifest: v, certificate: {} };
      no(t.knolo_kite_evaluate, { ...k, contract: v });
      no(t.knolo_kite_verify, { ...k, certificate: v });
      no(t.knolo_kar_evaluate, { ...q, plan: v });
      no(t.knolo_kar_verify, { ...q, result: v });
      no(t.knolo_kar_verify, { ...q, dossier: dos });
      no(t.knolo_cortex_verify, { mountId: 'p', answer: v });
    }
    const ok = { ...q, dossier: { manifest: { ok: 1 }, certificate: {} } };
    assert.equal(t.knolo_kar_verify.inputSchema.safeParse(ok).success, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
