import assert from 'node:assert/strict';
import test from 'node:test';
import { executeKnowledgeSyncHostDeploymentV5 } from '../dist/knowledge_sync_host_v5.js';

function makeBaseOptions(overrides = {}) {
  return {
    request: {
      requestId: 'sha256-' + 'a'.repeat(64),
      sender: 'local',
      summary: { summaryRoot: 'sha256-' + 'b'.repeat(64) },
    },
    discovery: {
      discover: () => [{ peerId: 'peer-1' }],
    },
    transport: {
      requestImage: () => {
        throw new Error('transport should not run');
      },
    },
    verification: {},
    now: 100,
    ...overrides,
  };
}

test('executeKnowledgeSyncHostDeploymentV5 rejects exotic built-ins, inherited options, empty peerId, and -0 now', async () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const bad of [null, undefined, [], strippedError, argsObj, new Date(), new Map()]) {
    await assert.rejects(() => executeKnowledgeSyncHostDeploymentV5(bad), /options/i);
  }

  // Blank explicit peerId must be rejected instead of falling back to singular peer selection.
  await assert.rejects(
    () => executeKnowledgeSyncHostDeploymentV5(makeBaseOptions({ peerId: '' })),
    /peerId/i
  );
  await assert.rejects(
    () => executeKnowledgeSyncHostDeploymentV5(makeBaseOptions({ peerId: '   ' })),
    /peerId/i
  );

  // Reject -0 clock and inherited maxAttempts/options.
  await assert.rejects(
    () => executeKnowledgeSyncHostDeploymentV5(makeBaseOptions({ now: -0 })),
    /clock/i
  );
  const inherited = Object.create(makeBaseOptions());
  await assert.rejects(() => executeKnowledgeSyncHostDeploymentV5(inherited));
});

test('selectPeer rejects sparse peer arrays, exotic peer records, blank/non-string peerId, and snapshots options once', async () => {
  // Sparse peer list with local prototype hole rejected.
  const holeProto = Object.create(Array.prototype);
  holeProto[1] = { peerId: 'peer-2' };
  // eslint-disable-next-line no-sparse-arrays
  const sparsePeers = Object.setPrototypeOf([{ peerId: 'peer-1' }, ,], holeProto);
  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5(
        makeBaseOptions({ discovery: { discover: () => sparsePeers } })
      ),
    /malformed peers/i
  );

  // Huge sparse peer array fails immediately.
  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5(
        makeBaseOptions({
          discovery: { discover: () => new Array(10_000_000) },
        })
      ),
    /malformed peers/i
  );

  // Non-string / blank / exotic peer entries rejected.
  const strippedPeer = Object.setPrototypeOf(new Error('p'), null);
  strippedPeer.peerId = 'peer-1';
  for (const badPeers of [
    [{ peerId: 123 }],
    [{ peerId: '   ' }],
    [strippedPeer],
    [Object.create({ peerId: 'peer-1' })],
  ]) {
    await assert.rejects(
      () =>
        executeKnowledgeSyncHostDeploymentV5(
          makeBaseOptions({ discovery: { discover: () => badPeers } })
        ),
      /malformed peers/i
    );
  }

  // Options getters read exactly once.
  let maxAttemptsReads = 0;
  let requestReads = 0;
  const base = makeBaseOptions();
  const tracked = { ...base };
  Object.defineProperty(tracked, 'maxAttempts', {
    enumerable: true,
    get() {
      maxAttemptsReads += 1;
      return 1;
    },
  });
  Object.defineProperty(tracked, 'request', {
    enumerable: true,
    get() {
      requestReads += 1;
      return base.request;
    },
  });
  await assert.rejects(() => executeKnowledgeSyncHostDeploymentV5(tracked));
  assert.equal(maxAttemptsReads, 1);
  assert.equal(requestReads, 1);
});
