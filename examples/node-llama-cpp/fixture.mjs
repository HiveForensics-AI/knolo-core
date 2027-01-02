// Synthetic archive service. The daily log and pocket card agree on
// the cutoff. Only the separate routing card names the pickup shelf.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';

export const caller = { agentId: 'desk' };
export const questions = ['Juniper courier cutoff', 'evening shelf routing'];

const shortRule =
  'Juniper courier cutoff\nBefore 18:00 use Amber. At or after 18:00 use Violet.';
const log = [
  shortRule,
  'Juniper courier cutoff change log',
  ...Array.from(
    { length: 12 },
    (_, n) =>
      'Shift ' +
      (n + 1) +
      ' checked the handoff book, counted empty totes ' +
      'and filed a copy of the transfer sheet.'
  ),
].join('\n');

export async function fixture(
  root,
  {
    read = true,
    maxExcerptBytes = 4096,
    swapped = false,
    maxAuditRecords = 16,
  } = {}
) {
  const route =
    'Evening shelf routing\n' +
    (swapped
      ? 'Amber goes to shelf B. Violet goes to shelf A.'
      : 'Amber goes to shelf A. Violet goes to shelf B.') +
    ' 晚班交接。';
  const principal = 'local:desk';
  const policy = {
    version: 1,
    default: 'deny',
    rules: (read ? ['query', 'read'] : ['query']).map((action) => ({
      effect: 'allow',
      action,
      kind: 'chunk',
      principal,
    })),
  };
  const image = createKnowledgeImageV5({
    actor: 'desk-example',
    policy,
    objects: [
      ['juniper courier cutoff.md', log],
      ['pocket.md', shortRule],
      ['routing.md', route],
    ].map(([path, body]) => ({
      kind: 'chunk',
      meta: { path },
      bytes: new TextEncoder().encode(body),
    })),
  });
  const path = join(root, 'desk.v5');
  const policyPath = join(root, 'policy.json');
  await writeFile(path, image.bytes, { flag: 'wx' });
  await writeFile(policyPath, JSON.stringify(policy), { flag: 'wx' });
  return KnoloOpenClawService.create({
    mounts: [
      {
        id: 'desk',
        path,
        policyPath,
        principal,
        agents: [caller.agentId],
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
      },
    ],
    auditDir: join(root, 'audit'),
    maxExcerptBytes,
    maxAuditRecords,
  });
}
