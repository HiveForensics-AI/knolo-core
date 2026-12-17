import {
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  createKnowledgeRunV1,
  queryKnowledgeImageV5,
} from '../../dist/index.js';
import {
  DurableAuthorityKeyringStoreV5,
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
  DurableKnowledgeRunStoreV5,
  DurableKnowledgeSyncReplayStoreV5,
} from '../../dist/node.js';

export const kinds = ['index', 'history', 'run', 'keyring', 'replay'];
export const image = createKnowledgeImageV5({ objects: [] });
export const nextImage = createKnowledgeImageV5({
  baseImage: image,
  objects: [
    { kind: 'source', bytes: new TextEncoder().encode('next'), meta: {} },
  ],
});

export function openStore(kind, file, options = {}) {
  switch (kind) {
    case 'index':
      return DurableKnowledgeQueryIndexStoreV5.open(
        file,
        image,
        undefined,
        options
      );
    case 'history':
      return DurableKnowledgeQueryHistoryStoreV5.open(
        file,
        createKnowledgeQueryHistoryV5(),
        options
      );
    case 'run':
      return DurableKnowledgeRunStoreV5.open(
        file,
        createKnowledgeRunV1({
          agentId: 'agent',
          imageStateRoot: image.stateRoot,
          input: {},
          createdAt: 0,
        }),
        options
      );
    case 'keyring':
      return DurableAuthorityKeyringStoreV5.open(
        file,
        {
          version: 1,
          sequence: 0,
          rotations: [],
          keys: [
            {
              version: 1,
              principal: 'root',
              keyId: 'old',
              algorithm: 'Ed25519',
              publicKey: new Uint8Array(32).fill(1),
              notBefore: 0,
            },
          ],
        },
        options
      );
    case 'replay':
      return DurableKnowledgeSyncReplayStoreV5.open(file, options);
    default:
      throw new Error(`Unknown store: ${kind}`);
  }
}

export function rotation(store) {
  const current = store.snapshot();
  const key = current.keys.at(-1);
  return {
    record: {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: key.keyId,
      principal: 'root',
      previousKeyId: key.keyId,
      keyId: `next-${current.sequence}`,
      algorithm: 'Ed25519',
      publicKey: new Uint8Array(32).fill(current.sequence + 2),
      notBefore: 100 + current.sequence,
      issuedAt: 100 + current.sequence,
      expiresAt: 300,
      signature: new Uint8Array(64),
    },
    options: {
      now: 150,
      resolveKey: () => key.publicKey,
      verifySignature: () => true,
    },
  };
}

export function mutate(kind, store) {
  switch (kind) {
    case 'index':
      return store.refresh(nextImage);
    case 'history':
      return store.append(
        queryKnowledgeImageV5(image, 'FROM source LIMIT 1'),
        1
      );
    case 'run':
      return store.start(1);
    case 'keyring': {
      const { record, options } = rotation(store);
      return store.appendRotation(record, options);
    }
    case 'replay':
      return store.replayCache.acceptVerifiedRequest(
        { requestId: `sha256-${'a'.repeat(64)}`, expiresAt: 500 },
        1
      );
    default:
      throw new Error(`Unknown store: ${kind}`);
  }
}

if (process.argv[2] === 'lease-owner') {
  const store = openStore(process.argv[3], process.argv[4], {
    lease: {
      ownerId: 'child',
      ttlMs: 20,
      now: () => 10,
      publication: process.argv[5] ?? 'auto',
    },
  });
  if (process.argv[3] !== 'index') mutate(process.argv[3], store);
  process.send({ ready: true, snapshot: store.snapshot() });
  setInterval(() => {}, 1_000);
}
