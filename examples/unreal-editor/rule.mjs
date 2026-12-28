// Only the stage label crosses the process boundary. Never load a scene in Node.
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  createKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';
import { createKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';

const principal = 'mcp:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal,
    kind: 'chunk',
  })),
};

// Fictional art-direction limits, in mm. Keep the two stages in the same image.
const rows = [
  { stage: 'blockout', gapMm: 5, overlapMm: 2 },
  { stage: 'finish', gapMm: 1, overlapMm: 0.5 },
];
const image = createKnowledgeImageV5({
  policy,
  objects: rows.map((row) => ({
    kind: 'chunk',
    bytes: new TextEncoder().encode(JSON.stringify(row)),
    meta: { namespace: 'seams' },
  })),
});
const pins = {
  byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
  stateRoot: image.stateRoot,
};
const expected = {
  byteSha256:
    '044b848a84639ce1c8314f832e118fff494866f516edbcee37c1dcbe10feeee9',
  stateRoot:
    'sha256-43f187c8b9bd36bd9c5d7cdae79adb2697a0fd2a3abd8bbd59e25e30d83531fa',
};

function check(ok, message) {
  if (!ok) throw new Error(message);
}

async function lookup(stage, root, out) {
  check(
    pins.byteSha256 === expected.byteSha256 &&
      pins.stateRoot === expected.stateRoot,
    'Unreviewed seam image'
  );
  const auditDir = path.join(root, 'audit');
  const imagePath = path.join(root, 'seams.v5');
  const policyPath = path.join(root, 'policy.json');
  await mkdir(auditDir);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const { server } = await createKnoloMcp({
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'seams',
        path: imagePath,
        sha256: expected.byteSha256,
        stateRoot: expected.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal,
      },
    ],
  });
  const client = new Client({ name: 'unreal-seams', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    check(!result.isError && result.structuredContent, 'MCP read failed');
    return result.structuredContent;
  };
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const { hits, receipts } = await call('knolo_search', { query: stage });
    if (hits.length !== 1) return { reason: 'Expected one stage rule' };
    const hit = hits[0];
    const { receiptId } = receipts[0];
    const receipt = JSON.parse(
      await readFile(path.join(auditDir, receiptId + '.json'), 'utf8')
    );
    const bundle = {
      version: 'knolo-receipt-bundle-v1',
      type: receipt.version,
      pack: expected,
      principal,
      policy,
      redacted: null,
      receipt,
    };
    const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
    check(
      report.integrity === 'record-and-replay' &&
        report.decision === 'allow' &&
        report.receiptId === receiptId &&
        receipt.query === stage,
      'Search did not replay'
    );
    const { imageId, objectId, stateRoot } = hit;
    const record = await call('knolo_get', { imageId, objectId, stateRoot });
    const span = receipt.returned[0];
    check(
      imageId === 'seams' &&
        stateRoot === expected.stateRoot &&
        record.objectId === objectId &&
        receipt.returned.length === 1 &&
        span.objectId === objectId &&
        span.start === 0 &&
        span.end === Buffer.byteLength(record.content) &&
        hit.excerpt === record.content,
      'Rule is not the complete cited record'
    );
    const rule = JSON.parse(record.content);
    if (rule.stage !== stage) return { reason: 'Stage did not match the rule' };
    if (out) {
      await mkdir(out);
      await writeFile(path.join(out, 'seams.v5'), image.bytes, { flag: 'wx' });
      await writeFile(
        path.join(out, 'receipt.json'),
        JSON.stringify(bundle, null, 2) + '\n',
        { flag: 'wx' }
      );
    }
    return {
      rule,
      citation: {
        receiptId,
        objectId,
        ...expected,
        integrity: report.integrity,
      },
    };
  } finally {
    await client.close();
  }
}

const [stage, out] = process.argv.slice(2);
if (stage === '--pins') {
  console.log(JSON.stringify(pins));
} else {
  check(/^[a-z]{1,24}$/.test(stage ?? ''), 'Expected a stage name');
  const root = await mkdtemp(path.join(tmpdir(), 'knolo-seams-'));
  try {
    console.log(JSON.stringify(await lookup(stage, root, out)));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
