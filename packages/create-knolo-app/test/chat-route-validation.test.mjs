import assert from 'node:assert/strict';
import test from 'node:test';
import { POST } from '../template/app/api/chat/route.js';

test('chat route POST returns 400 for missing request, inherited message, and non-plain body', async () => {
  const missingReq = await POST(null);
  assert.equal(missingReq.status, 400);
  assert.deepEqual(await missingReq.json(), { error: 'message is required' });

  const inheritedBody = Object.create({ message: 'from prototype' });
  const inheritedRes = await POST({ json: async () => inheritedBody });
  assert.equal(inheritedRes.status, 400);

  const dateBody = Object.assign(new Date(), { message: 'from date' });
  const dateRes = await POST({ json: async () => dateBody });
  assert.equal(dateRes.status, 400);

  const throwingRes = await POST({
    json() {
      throw new Error('sync boom');
    },
  });
  assert.equal(throwingRes.status, 400);
});
