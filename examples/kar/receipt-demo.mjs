import { verifyKnoloReceiptBundleV1 } from '../packages/core/dist/index.js';
import { createKnowledgeImageV5 } from '../packages/core/test/knowledge_image_v5.js';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));

async function main() {
  // 1. Create a minimal knowledge image
  const image = await createKnowledgeImageV5({
    actor: 'demo',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Climate change is affecting polar bears through loss of sea ice habitat.'
        ),
        meta: { source: 'climate-report-v1' },
      },
    ],
  });

  // 2. Create a minimal domain pack (CEG domain)
  const { createDomainPack } = await import('../packages/core/src/experimental/kar/authoring/domain.ts');
  const domainPack = {
    id: 'demo-climate',
    version: '1.0.0',
    rules: [
      {
        id: 'climate.polar-bears.v1',
        kind: 'phrase',
        pattern: 'polar bear',
        autoAccept: true,
        concept: 'record',
      },
    ],
  };

  // 3. Run the rule producer to generate CEG source
  const { runRuleProducer } = await import('../packages/core/src/experimental/kar/authoring/rules.ts');
  const ran = runRuleProducer({ pack: domainPack, image: image.bytes });

  if (!ran.ok) {
    console.error('Rule producer failed:', ran.diagnostics);
    process.exit(1);
  }

  // 4. Produce a KAR from the run
  const { createKarSession, evaluateKar } = await import('../packages/core/src/experimental/kar/session.js');
  const session = createKarSession({ image: image.bytes, graph: ran.run.sidecar });

  const evaluation = evaluateKar(session, {
    proposition: 'climate change polar bears',
    plan: {},
  });

  // 5. Build a receipt bundle
  const byteSha256 = sha256Hex(image.bytes);
  const stateRoot = session.image?.stateRoot || '';

  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256,
      stateRoot,
    },
    principal: 'demo-agent',
    policy: {},
    redacted: null,
    receipt: {
      version: 'knolo-n-v1',
      receiptId: 'qr-demo-001',
      recordDigest: 'sha256-' + byteSha256.slice(7),
      createdAt: new Date().toISOString(),
      imageId: 'demo-image',
      query: 'climate change polar bears',
      queryResult: {
        hits: [],
        plan: { textQuery: { terms: [] }, mode: 'any' },
        allowedHits: [],
      },
      authorization: { decision: 'allow', allowedHits: [], tool: 'knolo_kar_evaluate' },
      returned: [],
    },
  };

  // 6. Verify the receipt bundle
  try {
    const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
    console.log('=== Receipt Verify Report ===');
    console.log(JSON.stringify(report, null, 2));
    console.log('=============================');
    console.log('\nExpected fields present:');
    const required = [
      'version', 'type', 'receiptId', 'byteSha256', 'stateRoot',
      'principal', 'redactedCaller', 'integrity', 'decision', 'tool'
    ];
    const missing = required.filter(k => !(k in report));
    if (missing.length > 0) {
      console.log('  MISSING:', missing);
    } else {
      console.log('  All required fields present!');
    }
    // Check integrity type
    console.log('\nIntegrity:', report.integrity);
    console.log('Decision:', report.decision);
    console.log('Tool:', report.tool);
    if (report.redactedCaller !== undefined) {
      console.log('Redacted caller:', report.redactedCaller);
    }
  } catch (error) {
    console.error('Verification error:', error instanceof Error ? error.message : String(error));
  }
}

main().catch(err => { console.error(err); process.exit(1); });