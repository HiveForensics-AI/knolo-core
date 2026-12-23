import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  parseFlightEvents,
  parseFlightLogBindingMeta,
  runFlightCli,
} from '../bin/flight.mjs';

test('flight verify-log rejects chunk objects masquerading as flight-log metadata and rejects non-canonical byteLength metadata', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-flight-bind-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const logBytes = Buffer.from('flight-log-sample');
  const logPath = path.join(dir, 'sample.ulg');
  writeFileSync(logPath, logBytes);
  const sha = `sha256-${createHash('sha256').update(logBytes).digest('hex')}`;

  // 1. A chunk (not metadata) with role === 'flight-log' must be rejected.
  const chunkForged = createKnowledgeImageV5({
    actor: 'knolo-flight',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('forged chunk'),
        meta: {
          source: 'flight-log.txt',
          role: 'flight-log',
          logSha256: sha,
          byteLength: String(logBytes.length),
        },
      },
    ],
  });
  const chunkImgPath = path.join(dir, 'forged-chunk.knolo');
  writeFileSync(chunkImgPath, chunkForged.bytes);
  await assert.rejects(
    () =>
      runFlightCli(['verify-log', '--image', chunkImgPath, '--log', logPath]),
    /FLIGHT_EVENTS_INVALID: image must contain one flight-log object/
  );

  // 2. Leading-zero / non-canonical byteLength string like "017" or "+17" or whitespace " 17 " must fail closed.
  const badLenImg = createKnowledgeImageV5({
    actor: 'knolo-flight',
    sequence: 1,
    objects: [
      {
        kind: 'metadata',
        bytes: Buffer.from('meta'),
        meta: {
          source: 'flight-log.txt',
          role: 'flight-log',
          logSha256: sha,
          byteLength: `0${logBytes.length}`,
        },
      },
    ],
  });
  const badLenPath = path.join(dir, 'bad-len.knolo');
  writeFileSync(badLenPath, badLenImg.bytes);
  await assert.rejects(
    () =>
      runFlightCli(['verify-log', '--image', badLenPath, '--log', logPath]),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );

  // 3. Negative zero numeric byteLength must be rejected explicitly via Object.is(rawLength, -0).
  assert.throws(
    () => parseFlightLogBindingMeta({ logSha256: sha, byteLength: -0 }),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );
  assert.throws(
    () => parseFlightLogBindingMeta({ logSha256: sha, byteLength: '-0' }),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );
  assert.throws(
    () => parseFlightLogBindingMeta(Object.create({ logSha256: sha, byteLength: 0 })),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );
  assert.deepEqual(
    parseFlightLogBindingMeta({ logSha256: sha, byteLength: 0 }),
    { sha256: sha, byteLength: 0 }
  );

  const negZeroEvents = parseFlightEvents({
    format: 'flight-events-1',
    parser: { name: 'px4', version: '1', format: 'ulog' },
    log: { path: 'sample.ulg', sha256: sha, byteLength: -0 },
    events: [],
  });
  assert.equal(negZeroEvents.ok, false);
  assert.equal(negZeroEvents.code, 'FLIGHT_EVENTS_INVALID');
});
