import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  unlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  deserializeAuthorityKeyringV1,
  deserializeKnowledgeRunV1,
  startKnowledgeRunV1,
} from '../dist/index.js';
import {
  DurableAuthorityKeyringStoreV5,
  DurableKnowledgeRunStoreV5,
} from '../dist/node.js';

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeInitialRun(agentId = 'agent-a', createdAt = 10) {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode(`run image ${agentId}`),
        meta: {},
      },
    ],
  });
  return createKnowledgeRunV1({
    agentId,
    imageStateRoot: image.stateRoot,
    input: { task: agentId },
    createdAt,
  });
}

function makeKeyring(version = 1) {
  return {
    version,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-1',
        algorithm: 'Ed25519',
        publicKey: Uint8Array.from({ length: 32 }, (_, i) => i + 1),
        notBefore: 0,
      },
    ],
    rotations: [],
  };
}

test('DurableAuthorityKeyringStoreV5 and DurableKnowledgeRunStoreV5 reject invalid filePath and non-regular files cleanly', () => {
  const dir = makeTempDir('knolo-v5-stores-path-');
  try {
    const existingDir = join(dir, 'dir-as-file');
    mkdirSync(existingDir);

    const invalidPaths = [
      '',
      '   ',
      join(dir, 'bad\0path.v5'),
      `${join(dir, 'trailing-slash')}/`,
      `${join(dir, 'trailing-backslash')}\\`,
      '.',
      '..',
    ];

    for (const badPath of invalidPaths) {
      assert.throws(
        () => DurableAuthorityKeyringStoreV5.open(badPath, makeKeyring(1)),
        /filePath|path|directory/i,
        `keyring store should reject invalid path ${JSON.stringify(badPath)}`
      );
      assert.throws(
        () => DurableKnowledgeRunStoreV5.open(badPath, makeInitialRun()),
        /filePath|path|directory/i,
        `run store should reject invalid path ${JSON.stringify(badPath)}`
      );
    }

    assert.throws(
      () => DurableAuthorityKeyringStoreV5.open(existingDir),
      /regular file/i
    );
    assert.equal(existsSync(`${existingDir}.lock`), false);

    assert.throws(
      () => DurableKnowledgeRunStoreV5.open(existingDir),
      /regular file/i
    );
    assert.equal(existsSync(`${existingDir}.lock`), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DurableAuthorityKeyringStoreV5.open rejects invalid initial keyring version and snapshots initial once without TOCTOU', () => {
  const dir = makeTempDir('knolo-v5-keyring-hardening-');
  try {
    const badVersionPath = join(dir, 'bad-version.v5');
    assert.throws(
      () => DurableAuthorityKeyringStoreV5.open(badVersionPath, makeKeyring(2)),
      /Malformed V5 authority keyring/i
    );
    assert.equal(existsSync(badVersionPath), false);
    assert.equal(existsSync(`${badVersionPath}.lock`), false);

    const nullInitialPath = join(dir, 'null-initial.v5');
    assert.throws(
      () => DurableAuthorityKeyringStoreV5.open(nullInitialPath, null),
      /Malformed V5 authority keyring/i
    );
    assert.equal(existsSync(nullInitialPath), false);
    assert.equal(existsSync(`${nullInitialPath}.lock`), false);

    // Single-pass snapshot: mutating getters must not change persisted keyring or diverge from memory.
    const toctouPath = join(dir, 'toctou-keyring.v5');
    const valid = makeKeyring(1);
    let sequenceReads = 0;
    const shiftyInitial = {
      version: 1,
      get sequence() {
        sequenceReads += 1;
        return sequenceReads === 1 ? 0 : 99;
      },
      keys: valid.keys,
      rotations: [],
    };
    const store = DurableAuthorityKeyringStoreV5.open(
      toctouPath,
      shiftyInitial
    );
    try {
      assert.equal(sequenceReads, 1);
      assert.equal(store.snapshot().sequence, 0);
      const onDisk = deserializeAuthorityKeyringV1(
        new Uint8Array(readFileSync(toctouPath))
      );
      assert.equal(onDisk.sequence, 0);
      // Post-open caller mutation of publicKey buffer must not mutate store state.
      valid.keys[0].publicKey[0] ^= 0xff;
      assert.equal(store.snapshot().keys[0].publicKey[0], 1);
    } finally {
      store.close();
    }
    assert.equal(
      readdirSync(dir).some((name) => name.endsWith('.lock')),
      false
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DurableKnowledgeRunStoreV5.open and update snapshot inputs once to prevent getter TOCTOU between verification, persistence, and memory', () => {
  const dir = makeTempDir('knolo-v5-run-toctou-');
  try {
    const runA = makeInitialRun('agent-a', 10);
    const runB = makeInitialRun('agent-b', 20);
    const startedA = startKnowledgeRunV1(runA, 11);
    const cpA1 = checkpointKnowledgeRunV1(startedA, { step: 1 }, 12);
    const cpA2 = checkpointKnowledgeRunV1(startedA, { step: 2 }, 13);

    // 1. open() must reject explicit null initial cleanly without leaving lock.
    const nullPath = join(dir, 'null-run.v5');
    assert.throws(
      () => DurableKnowledgeRunStoreV5.open(nullPath, null),
      /Malformed V5 durable run/i
    );
    assert.equal(existsSync(nullPath), false);
    assert.equal(existsSync(`${nullPath}.lock`), false);

    // 1b. Sparse arrays and detached ArrayBuffers in initial keyring / run fail closed cleanly.
    const sparseKeyringPath = join(dir, 'sparse-keyring.v5');
    const sparseKeys = [];
    sparseKeys[1] = makeKeyring(1).keys[0];
    assert.throws(
      () =>
        DurableAuthorityKeyringStoreV5.open(sparseKeyringPath, {
          version: 1,
          sequence: 0,
          keys: sparseKeys,
          rotations: [],
        }),
      /Malformed V5 authority keyring/i
    );
    assert.equal(existsSync(`${sparseKeyringPath}.lock`), false);

    const detachedBuf = new ArrayBuffer(32);
    const detachedKey = new Uint8Array(detachedBuf);
    structuredClone(detachedBuf, { transfer: [detachedBuf] });
    const detachedKeyringPath = join(dir, 'detached-keyring.v5');
    assert.throws(
      () =>
        DurableAuthorityKeyringStoreV5.open(detachedKeyringPath, {
          version: 1,
          sequence: 0,
          keys: [{ ...makeKeyring(1).keys[0], publicKey: detachedKey }],
          rotations: [],
        }),
      /Malformed V5 authority key/i
    );
    assert.equal(existsSync(`${detachedKeyringPath}.lock`), false);

    // 1c. Existing lockfile is never removed when open() fails with EEXIST.
    const lockedPath = join(dir, 'already-locked.v5');
    const held = DurableKnowledgeRunStoreV5.open(lockedPath, runA);
    try {
      assert.throws(
        () => DurableKnowledgeRunStoreV5.open(lockedPath, runA),
        /already locked/i
      );
      assert.equal(existsSync(`${lockedPath}.lock`), true);
    } finally {
      held.close();
    }
    assert.equal(existsSync(`${lockedPath}.lock`), false);

    // 2. open() with a mutating getter that switches from runA to runB after initial validation.
    const openPath = join(dir, 'open-toctou.v5');
    let openAgentReads = 0;
    const makeSwitchingRun = (first, second, onRead) => {
      const obj = {};
      for (const key of Object.keys(first)) {
        let count = 0;
        Object.defineProperty(obj, key, {
          enumerable: true,
          get() {
            count += 1;
            if (key === 'agentId') onRead?.(count);
            // Switch on a later read (e.g., during clone/persist if not snapshotted once).
            return count <= 3 ? first[key] : second[key];
          },
        });
      }
      return obj;
    };

    const switchingInitial = makeSwitchingRun(runA, runB, (c) => {
      openAgentReads = c;
    });
    const store = DurableKnowledgeRunStoreV5.open(openPath, switchingInitial);
    try {
      assert.equal(openAgentReads, 1);
      assert.equal(store.runId, runA.runId);
      assert.equal(store.runRoot, runA.runRoot);
      const persistedInitial = deserializeKnowledgeRunV1(
        new Uint8Array(readFileSync(openPath))
      );
      assert.equal(persistedInitial.runId, runA.runId);
      assert.equal(persistedInitial.runRoot, runA.runRoot);

      store.update(startedA);

      // 3. update() with a mutating getter that switches from cpA1 to cpA2 after verification/prefix checks.
      let updateReads = 0;
      const switchingNext = {};
      for (const key of Object.keys(cpA1)) {
        let count = 0;
        Object.defineProperty(switchingNext, key, {
          enumerable: true,
          get() {
            count += 1;
            if (key === 'runRoot') updateReads = count;
            // After verifyKnowledgeRunV1 + hasEventPrefix, switch to cpA2 (or diverge disk vs memory).
            if (count <= 4) return cpA1[key];
            return cpA2[key];
          },
        });
      }

      const returned = store.update(switchingNext);
      assert.equal(updateReads, 1);
      assert.equal(returned.runRoot, cpA1.runRoot);
      assert.equal(store.runRoot, cpA1.runRoot);
      const persistedAfter = deserializeKnowledgeRunV1(
        new Uint8Array(readFileSync(openPath))
      );
      assert.equal(persistedAfter.runRoot, cpA1.runRoot);
      assert.deepEqual(persistedAfter.checkpoint.state, { step: 1 });
    } finally {
      store.close();
    }
    assert.equal(
      readdirSync(dir).some((name) => name.endsWith('.lock')),
      false
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Opens, closes and reopens every durable store in the folder it is given.
const REOPEN_STORES = `
import { join } from 'node:path';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
} from ${JSON.stringify(new URL('../dist/index.js', import.meta.url).href)};
import {
  DurableAuthorityKeyringStoreV5,
  DurableKnowledgeImageStoreV5,
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
  DurableKnowledgeRunStoreV5,
  DurableKnowledgeSyncReplayStoreV5,
} from ${JSON.stringify(new URL('../dist/node.js', import.meta.url).href)};
const path = (name) => join(process.argv[1], name);
const image = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('note'), meta: {} }],
});
const run = createKnowledgeRunV1({
  agentId: 'agent-a',
  imageStateRoot: image.stateRoot,
  input: {},
  createdAt: 10,
});
const keyring = { version: 1, sequence: 0, keys: [], rotations: [] };
const lease = { ttlMs: 60000 };
const stores = {
  image: () => DurableKnowledgeImageStoreV5.open(path('image'), image),
  leased: () =>
    DurableKnowledgeImageStoreV5.open(path('leased'), image, { lease }),
  run: () => DurableKnowledgeRunStoreV5.open(path('run'), run),
  keyring: () => DurableAuthorityKeyringStoreV5.open(path('keyring'), keyring),
  index: () => DurableKnowledgeQueryIndexStoreV5.open(path('index'), image),
  history: () => DurableKnowledgeQueryHistoryStoreV5.open(path('history')),
  replay: () => DurableKnowledgeSyncReplayStoreV5.open(path('replay')),
};
for (const [name, open] of Object.entries(stores)) {
  console.log(name);
  open().close();
  open().close();
}
`;

test('V5 durable stores can be opened again in a folder with a non-ASCII name', (t) => {
  const dir = makeTempDir('knolo-v5-stores-name-');
  const folders = ['José', '홍길동'].map((name) => join(dir, name));
  t.after(() => {
    for (const folder of folders) {
      // Not rmSync(): some Node 24 releases on Windows misread these names.
      for (const file of readdirSync(folder)) unlinkSync(join(folder, file));
      rmdirSync(folder);
    }
    rmdirSync(dir);
  });
  for (const folder of folders) mkdirSync(folder);

  for (const folder of folders) {
    // A process for each folder, because the failure can end the process.
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '--eval', REOPEN_STORES, folder],
      { encoding: 'utf8' }
    );
    assert.equal(child.status, 0, `${folder}: ${child.stdout}${child.stderr}`);
    assert.deepEqual(readdirSync(folder).sort(), [
      'history',
      'image',
      'index',
      'keyring',
      'leased',
      'replay',
      'run',
    ]);
  }
});
