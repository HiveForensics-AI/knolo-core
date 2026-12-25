import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import {
  abandonOfferClaim,
  assertOfferUnused,
  normalizeOfferIndex,
  readOfferIndex,
} from '../dist/client.js';

const OFFER_ID = `sha256-${'ab'.repeat(32)}`;
const RECEIPT_ID = `sha256-${'cd'.repeat(32)}`;

async function withIndex(raw, body) {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo-exchange-index-'));
  try {
    const home = path.join(root, 'home');
    await mkdir(path.join(home, 'exchange'), { recursive: true });
    if (raw !== undefined) {
      await writeFile(path.join(home, 'exchange', 'offers.json'), raw);
    }
    return await body(home);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('a missing offers.json index reads as an empty ledger', async () => {
  await withIndex(undefined, async (home) => {
    assert.deepEqual({ ...(await readOfferIndex(home)) }, {});
    // No claim exists yet, so a first use of the offer is allowed.
    await assertOfferUnused(home, OFFER_ID);
  });
});

test('a recorded offer still blocks replay from a well-formed index', async () => {
  await withIndex(JSON.stringify({ [OFFER_ID]: RECEIPT_ID }), async (home) => {
    assert.deepEqual(
      { ...(await readOfferIndex(home)) },
      {
        [OFFER_ID]: RECEIPT_ID,
      }
    );
    await assert.rejects(() => assertOfferUnused(home, OFFER_ID), /replay/);
  });
});

test('a non-object offers.json fails closed instead of silently granting a claim', async () => {
  // `null` used to crash with a TypeError, while arrays and primitives were
  // silently cast to a ledger and let a replay through.
  for (const raw of ['null', '[]', '42', '"receipt"', 'true']) {
    await withIndex(raw, async (home) => {
      await assert.rejects(
        () => readOfferIndex(home),
        /V5 exchange offer index is malformed/i,
        `expected ${raw} to be rejected`
      );
      await assert.rejects(
        () => assertOfferUnused(home, OFFER_ID),
        /V5 exchange offer index is malformed/i
      );
      await assert.rejects(
        () => abandonOfferClaim(home, OFFER_ID),
        /V5 exchange offer index is malformed/i
      );
    });
  }
});

test('unparsable offers.json bytes fail closed', async () => {
  await withIndex('{not json', async (home) => {
    await assert.rejects(
      () => readOfferIndex(home),
      /V5 exchange offer index is malformed/i
    );
  });
});

test('non-string or blank receipt ids in offers.json fail closed', async () => {
  for (const entry of [12345, null, true, '', [], {}]) {
    await withIndex(JSON.stringify({ [OFFER_ID]: entry }), async (home) => {
      await assert.rejects(
        () => readOfferIndex(home),
        /V5 exchange offer index is malformed/i,
        `expected entry ${JSON.stringify(entry)} to be rejected`
      );
      // The security-relevant case: no replay claim may be granted.
      await assert.rejects(
        () => assertOfferUnused(home, OFFER_ID),
        /V5 exchange offer index is malformed/i
      );
    });
  }
});

test('prototype keys are treated as ordinary offer ids, not inherited state', async () => {
  // A null-prototype ledger means `toString`/`constructor` lookups only match
  // when the key was actually recorded.
  const recorded = `sha256-${'ef'.repeat(32)}`;
  const index = normalizeOfferIndex(
    JSON.parse(`{"constructor":"${recorded}","__proto__":"${recorded}"}`)
  );
  assert.deepEqual(Object.getPrototypeOf(index), null);
  assert.equal(index['toString'], undefined);
  assert.equal(index['hasOwnProperty'], undefined);
  assert.equal(index['valueOf'], undefined);
  assert.equal(index['constructor'], recorded);
  // `__proto__` arrives from JSON as an own key and must stay data only.
  assert.equal(index['__proto__'], recorded);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getPrototypeOf({}), Object.prototype);

  await withIndex(JSON.stringify({ [OFFER_ID]: RECEIPT_ID }), async (home) => {
    const ledger = await readOfferIndex(home);
    assert.deepEqual(Object.getPrototypeOf(ledger), null);
    // Inherited names never look like a recorded offer.
    for (const key of ['toString', 'constructor', 'valueOf', '__proto__']) {
      assert.equal(ledger[key], undefined);
    }
  });
});

test('an inherited-only prototype key does not block a genuine offer', async () => {
  await withIndex(
    JSON.stringify({ [RECEIPT_ID]: RECEIPT_ID }),
    async (home) => {
      // `toString` is inherited on plain objects but was never recorded here.
      await assertOfferUnused(home, 'toString').catch((error) => {
        // The offer id itself is malformed for path helpers, but the ledger
        // lookup must not have reported a replay.
        assert.doesNotMatch(error.message, /replay/);
      });
    }
  );
});

test('normalizeOfferIndex accepts plain objects including null-prototype records only', () => {
  const plain = normalizeOfferIndex({ [OFFER_ID]: RECEIPT_ID });
  assert.equal(plain[OFFER_ID], RECEIPT_ID);

  const nullProto = Object.create(null);
  nullProto[OFFER_ID] = RECEIPT_ID;
  const fromNull = normalizeOfferIndex(nullProto);
  assert.equal(fromNull[OFFER_ID], RECEIPT_ID);
  assert.equal(Object.getPrototypeOf(fromNull), null);
});

test('normalizeOfferIndex rejects built-in and exotic objects instead of returning an empty ledger', () => {
  const builtIns = [
    new Date(),
    new Map(),
    new Set(),
    new RegExp('a'),
    new Error('ledger error'),
    Promise.resolve('receipt'),
    new Uint8Array([1, 2, 3]),
    new DataView(new ArrayBuffer(8)),
    new (Object.getPrototypeOf(async () => {}).constructor)(),
  ];
  for (const value of builtIns) {
    assert.throws(
      () => normalizeOfferIndex(value),
      /V5 exchange offer index is malformed/,
      `expected ${Object.prototype.toString.call(value)} to be rejected`
    );
  }
});

test('normalizeOfferIndex rejects prototype-stripped Errors and built-ins', () => {
  const stripped = [
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new Promise(() => {}), null),
    Object.setPrototypeOf(new Uint8Array(2), null),
  ];
  for (const value of stripped) {
    assert.throws(
      () => normalizeOfferIndex(value),
      /V5 exchange offer index is malformed/
    );
  }
});

test('normalizeOfferIndex rejects class instances and hostile getPrototypeOf traps', () => {
  class CustomLedger {}
  assert.throws(
    () => normalizeOfferIndex(new CustomLedger()),
    /V5 exchange offer index is malformed/
  );
  const badProxy = new Proxy(
    { [OFFER_ID]: RECEIPT_ID },
    {
      getPrototypeOf() {
        throw new Error('trap');
      },
    }
  );
  assert.throws(
    () => normalizeOfferIndex(badProxy),
    /V5 exchange offer index is malformed/
  );
});
