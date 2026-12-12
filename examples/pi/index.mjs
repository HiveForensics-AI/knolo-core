import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { KnoloOpenClawService, KNOLO_SEARCH_DESCRIPTION } from '@knolo/tools';
import { Type } from 'typebox';

const caller = { agentId: 'pi' };
const name = 'knolo_search';

// The operator chooses one image. Never resolve a path relative to Pi's cwd.
async function open(file) {
  if (!file || !isAbsolute(file))
    throw new Error('Set an absolute KNOLO_PI_CONFIG');
  const config = JSON.parse(
    (await readFile(file, 'utf8')).replace(/^\uFEFF/, '')
  );
  const { auditDir, mounts } = config;
  if (
    mounts.length !== 1 ||
    ![auditDir, mounts[0].path, mounts[0].policyPath].every(isAbsolute)
  ) {
    throw new Error('Expected one mount and absolute paths');
  }
  const service = await KnoloOpenClawService.create(config);
  await service.verify(mounts[0].id, caller);
  return { service, auditDir };
}

async function check({ service, auditDir }, receiptId) {
  if (typeof receiptId !== 'string' || !/^qr_[0-9a-f]{24}$/.test(receiptId)) {
    throw new Error('Invalid receipt ID');
  }
  await service.verifyReceipt(receiptId);
  const bytes = await readFile(join(auditDir, receiptId + '.json'));
  const receipt = JSON.parse(bytes.toString('utf8'));
  if (
    receipt.receiptId !== receiptId ||
    receipt.caller.agentId !== caller.agentId
  ) {
    throw new Error('Unexpected receipt');
  }
  return createHash('sha256').update(bytes).digest('hex');
}

export default function knolo(pi) {
  const file = process.env.KNOLO_PI_CONFIG;
  pi.registerTool({
    name,
    label: 'Knolo search',
    executionMode: 'sequential',
    description: KNOLO_SEARCH_DESCRIPTION,
    parameters: Type.Object(
      { query: Type.String({ minLength: 1 }) },
      { additionalProperties: false }
    ),
    async execute(_id, args, signal) {
      if (
        !args ||
        !Object.hasOwn(args, 'query') ||
        typeof args.query !== 'string' ||
        Object.keys(args).length !== 1
      ) {
        throw new Error('Expected only a search query');
      }
      const current = () => signal?.throwIfAborted();
      current();
      try {
        const host = await open(file);
        current();
        const result = await host.service.search(
          { query: args.query },
          caller,
          current
        );
        const { receiptId } = result.receipts[0];
        const sha256 = await check(host, receiptId);
        current();
        return {
          content: [{ type: 'text', text: JSON.stringify(result) }],
          details: { receiptId, sha256 },
        };
      } catch {
        current();
        // Configuration errors can contain local paths. Keep them out of the prompt.
        throw new Error(
          'Knolo search failed. Check the mount, policy and audit directory.'
        );
      }
    },
  });

  pi.registerCommand('knolo-replay', {
    description:
      'Replay the last Knolo search receipt on the current Pi branch',
    async handler(_args, ctx) {
      const entry = ctx.sessionManager
        .getBranch()
        .findLast(
          (e) =>
            e.type === 'message' &&
            e.message.role === 'toolResult' &&
            e.message.toolName === name
        );
      if (!entry || entry.message.isError) {
        ctx.ui.notify(
          'The latest Knolo search is absent or failed on this branch.',
          'warning'
        );
        return;
      }
      try {
        const { receiptId, sha256 } = entry.message.details;
        if ((await check(await open(file), receiptId)) !== sha256) {
          throw new Error('Receipt changed');
        }
        ctx.ui.notify('Replayed Knolo receipt ' + receiptId, 'info');
      } catch {
        ctx.ui.notify(
          'Could not verify the Knolo receipt on this branch.',
          'error'
        );
      }
    },
  });
}
