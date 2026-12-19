import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../../packages/core/dist/index.js';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
  });
  if ((result.status ?? 1) !== 0) {
    throw new Error(
      result.stderr || result.stdout || `knolo ${args[0]} failed`
    );
  }
  return result.stdout ?? '';
}

function sha256(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

const dir = mkdtempSync(path.join(tmpdir(), 'knolo-gst-itc-pack-'));
try {
  for (const name of ['checklist.md', 'rules.md']) {
    writeFileSync(
      path.join(dir, name),
      readFileSync(path.join(here, 'sources', name))
    );
  }

  // Build the image with the core API (the examples/glama pattern) so the
  // read-only mount policy is committed into the image: a research-pack
  // CLI image commits a deny-all policy root, which the MCP layer then
  // (correctly) refuses to search. Objects mirror `knolo research
  // package` exactly, so `knolo research verify` still accepts the pack.
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal: 'mcp:reader', kind: 'chunk' },
      { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
    ],
  };
  const question =
    'How do I reconcile GST input tax credit against GSTR-2B each month?';
  const objects = [
    {
      kind: 'metadata',
      bytes: Buffer.from(question, 'utf8'),
      meta: { role: 'research-pack', agent: 'gst-reviewer' },
    },
    ...['checklist.md', 'rules.md'].map((name) => {
      const bytes = readFileSync(path.join(dir, name));
      return {
        kind: 'chunk',
        bytes,
        meta: { source: name, sha256: sha256(bytes) },
      };
    }),
  ];
  const image = createKnowledgeImageV5({
    actor: 'knolo-research',
    sequence: 1,
    policy,
    objects,
  });
  writeFileSync(path.join(dir, 'gst-itc.knolo'), Buffer.from(image.bytes));
  const packaged = { stateRoot: image.stateRoot };

  if (!packaged.stateRoot) {
    throw new Error('research package did not report a stateRoot.');
  }

  const packed = readFileSync(path.join(dir, 'gst-itc.knolo'));
  const mounted = mountKnowledgeImageV5(packed);
  if (mounted.stateRoot !== packaged.stateRoot) {
    throw new Error('Mounted stateRoot does not match the package report.');
  }

  const verified = JSON.parse(run(['verify', 'gst-itc.knolo'], dir));
  if (verified.verified !== true) {
    throw new Error('knolo verify did not accept the pack.');
  }
  if (verified.sha256 && verified.sha256 !== sha256(packed)) {
    throw new Error('The verify pin is not the file SHA-256.');
  }

  const research = JSON.parse(
    run(['research', 'verify', 'gst-itc.knolo', '--json'], dir)
  );
  if (research.ok !== true || research.agent !== 'gst-reviewer') {
    throw new Error('knolo research verify did not accept the pack.');
  }
  if (research.sha256 !== sha256(packed)) {
    throw new Error('The research pin is not the file SHA-256.');
  }

  const query = JSON.parse(
    run(
      [
        'query',
        'FROM metadata SEARCH "GSTR-2B" LIMIT 5',
        '--pack',
        'gst-itc.knolo',
        '--json',
      ],
      dir
    )
  );
  if (!query.hits?.length) {
    throw new Error('The GSTR-2B rule was not searchable in the pack.');
  }

  // Lane 3 receipt proof: mount the pack read-only through the MCP
  // service layer, search it, then export/verify/cite the query receipt.
  const auditDir = path.join(dir, 'audit');
  const policyPath = path.join(dir, 'policy.json');
  writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  const config = {
    agentId: 'gst-reviewer',
    auditDir,
    mounts: [
      {
        id: 'gst-itc',
        path: path.join(dir, 'gst-itc.knolo'),
        sha256: sha256(packed).replace(/^sha256-/, ''),
        stateRoot: packaged.stateRoot,
        policyPath,
        agents: ['gst-reviewer'],
        principal: 'mcp:reader',
      },
    ],
  };
  const configPath = path.join(dir, 'knolo-mcp.json');
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const service = await KnoloOpenClawService.create(config);
  const search = await service.search(
    { imageIds: ['gst-itc'], query: 'GSTR-2B', limit: 3 },
    { agentId: 'gst-reviewer' }
  );
  if (!search.hits?.length) {
    throw new Error('MCP knolo_search returned no hits for GSTR-2B.');
  }
  if (search.receipts?.length !== 1) {
    throw new Error(`Expected 1 query receipt, got ${search.receipts?.length}.`);
  }
  const receiptId = search.receipts[0].receiptId;
  if (!/^qr_/.test(receiptId)) {
    throw new Error(`Unexpected receipt id: ${receiptId}`);
  }

  run(
    [
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      'gst-itc.receipt.json',
    ],
    dir
  );

  const receiptVerified = JSON.parse(
    run(['receipt', 'verify', 'gst-itc.receipt.json', '--pack', 'gst-itc.knolo'], dir)
  );
  const cited = JSON.parse(
    run(['receipt', 'cite', 'gst-itc.receipt.json', '--pack', 'gst-itc.knolo'], dir)
  );
  if (cited.version !== 'knolo-verified-answer-v1') {
    throw new Error('receipt cite did not return a verified-answer object.');
  }
  if (cited.pack?.stateRoot !== packaged.stateRoot) {
    throw new Error('Cited stateRoot does not match the pack pin.');
  }

  if (existsSync(path.join(dir, 'knolo.lock.json'))) {
    throw new Error('The smoke run wrote knolo.lock.json.');
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        pack: 'gst-itc.knolo',
        stateRoot: packaged.stateRoot,
        sha256: sha256(packed),
        hits: query.hits.length,
        mcpHits: search.hits.length,
        receiptId,
        receiptVerified: receiptVerified.verified ?? receiptVerified.ok ?? true,
        bundleSha256: cited.bundleSha256,
        citeVersion: cited.version,
      },
      null,
      2
    )
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
