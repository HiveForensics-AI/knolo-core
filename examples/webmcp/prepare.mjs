import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { runReceiptCli } from '../../packages/cli/bin/receipt.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const glama = join(here, '..', 'glama');

export async function makeSample() {
  const auditDir = await mkdtemp(join(tmpdir(), 'knolo-webmcp-audit-'));
  try {
    const { stateRoot, sha256 } = JSON.parse(
      await readFile(join(glama, 'pins.json'), 'utf8')
    );
    const config = {
      auditDir,
      mounts: [
        {
          id: 'public-demo',
          path: join(glama, 'demo.v5'),
          policyPath: join(glama, 'policy.json'),
          stateRoot,
          sha256,
          principal: 'mcp:reader',
          agents: ['reviewer'],
        },
      ],
    };
    const configPath = join(auditDir, 'config.json');
    await writeFile(configPath, JSON.stringify(config));
    const service = await KnoloOpenClawService.create(config);
    async function bundle(query, limit) {
      const result = await service.search(
        { query, limit },
        { agentId: 'reviewer' }
      );
      return runReceiptCli(
        [
          'export',
          result.receipts[0].receiptId,
          '--config',
          configPath,
          '--redact',
        ],
        { core, print() {} }
      );
    }
    const pairs = [];
    for (const query of ['knolo OR refunds', 'refunds']) {
      pairs.push([await bundle(query, 1), await bundle(query, 4)]);
    }
    return { pairs, image: await readFile(join(glama, 'demo.v5')) };
  } finally {
    await rm(auditDir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { pairs, image } = await makeSample();
  const site = await mkdtemp(join(tmpdir(), 'knolo-webmcp-site-'));
  for (const file of ['index.html', 'compare.mjs', 'page.mjs', 'smoke.html']) {
    await cp(join(here, file), join(site, file));
  }
  await cp(join(here, '../../packages/core/dist'), join(site, 'core'), {
    recursive: true,
  });
  await writeFile(join(site, 'demo.v5'), image);
  await writeFile(join(site, 'pairs.json'), JSON.stringify(pairs));
  console.log(site);
}
