import { AxMockAIService } from '@ax-llm/ax';
import { KnoloOpenClawService } from '@knolo/tools';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLookup } from './lookup.mjs';

export const caller = { agentId: 'ax-example' };
export const annual = {
  question: 'How long do annual enterprise customers have to request refunds?',
  query: 'annual enterprise refunds',
  required: ['Annual enterprise'],
};
export const monthlyLine = 'Monthly plans are available within 14 days.';
export const annualLine =
  'Annual enterprise refunds are available within 30 days.';

export async function openDemo(auditDir) {
  const dir = fileURLToPath(new URL('../glama/', import.meta.url));
  const pins = JSON.parse(await readFile(join(dir, 'pins.json'), 'utf8'));
  return KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        ...pins,
        id: 'support',
        agents: [caller.agentId],
        principal: 'mcp:reader',
        path: join(dir, 'demo.v5'),
        policyPath: join(dir, 'policy.json'),
      },
    ],
  });
}

// Ax owns prompt rendering, parsing, validation and the retry. Only the
// provider response is scripted. No credentials or model endpoint required.
export function scripted(reply) {
  return new AxMockAIService({
    chatResponse: async (request) => ({
      results: [
        { index: 0, content: await reply(request), finishReason: 'stop' },
      ],
    }),
  });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const dir = await mkdtemp(join(tmpdir(), 'knolo-ax-'));
  try {
    const service = await openDemo(dir);
    const lookup = makeLookup({ service, caller, imageId: 'support' });
    let attempts = 0;
    const ai = scripted(() =>
      ++attempts === 1
        ? 'Label: L2\nQuote: ' + monthlyLine
        : 'Label: L1\nQuote: ' + annualLine
    );
    const answer = await lookup(ai, annual);
    console.log(JSON.stringify({ attempts, answer }, null, 2));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
