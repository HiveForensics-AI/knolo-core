// Offline oracle: read every known-answer vector from the committed image and
// recompute it with node:crypto (OpenSSL). The pack is only trustworthy if the
// packed bytes still verify against an independent local implementation.
// Usage: node examples/crypto-known-answer-vectors-pack/oracle.mjs
import assert from 'node:assert/strict';
import {
  createCipheriv,
  createHash,
  createHmac,
  hkdfSync,
  pbkdf2Sync,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountKnowledgeImageV5 } from '@knolo/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const imagePath = path.join(here, 'verification', 'skills.v5');

const hex = (s) => Buffer.from(s, 'hex');
const decode = (bytes) => new TextDecoder().decode(bytes);

function computeVector(vector) {
  const { input, id } = vector;
  if (id.startsWith('aes-')) {
    const cipher = createCipheriv(input.algorithm, hex(input.key), null);
    cipher.setAutoPadding(false);
    return Buffer.concat([cipher.update(hex(input.plaintext)), cipher.final()]).toString('hex');
  }
  if (id.startsWith('hkdf-')) {
    return Buffer.from(
      hkdfSync(
        'sha256',
        hex(input.ikm),
        input.salt ? hex(input.salt) : Buffer.alloc(0),
        input.info ? hex(input.info) : Buffer.alloc(0),
        input.length
      )
    ).toString('hex');
  }
  if (id.startsWith('hmac-')) {
    const key = input.keyEncoding === 'hex' ? hex(input.key) : Buffer.from(input.key, 'utf8');
    const data = input.dataEncoding === 'hex' ? hex(input.data) : Buffer.from(input.data, 'utf8');
    const full = createHmac(input.algorithm.replace(/^hmac-/, ''), key).update(data).digest('hex');
    return input.truncatedToBits === 128 ? full.slice(0, 32) : full;
  }
  if (id.startsWith('pbkdf2-')) {
    return pbkdf2Sync(input.password, input.salt, input.iterations, input.dkLen, 'sha1').toString('hex');
  }
  if (id.startsWith('digest-')) {
    return createHash(input.algorithm).update(input.message, 'utf8').digest('hex');
  }
  if (id.startsWith('chacha20-poly1305-')) {
    const cipher = createCipheriv('chacha20-poly1305', hex(input.key), hex(input.nonce), {
      authTagLength: 16,
    });
    cipher.setAAD(hex(input.aad));
    const ct = Buffer.concat([cipher.update(hex(input.plaintext)), cipher.final()]);
    return `${ct.toString('hex')}:${cipher.getAuthTag().toString('hex')}`;
  }
  throw new Error(`oracle does not know how to recompute ${id}`);
}

const image = mountKnowledgeImageV5(readFileSync(imagePath));
// A window can end in the middle of a vector block, and objects are not
// stored in file order, so each file's text is rebuilt first: group its
// chunks by the `source:` header, sort them by the line range in the
// locator, and join.
function fileCorpora() {
  const bySource = new Map();
  for (const object of image.objects) {
    const text = decode(object.bytes);
    const header = /^source: (.+)\nlocator: lines (\d+)-(\d+)\n\n/.exec(text);
    if (!header) continue;
    const [, source, start] = header;
    if (!bySource.has(source)) bySource.set(source, []);
    // Strip the citation header; the body text is what the lines hold.
    bySource.get(source).push({ start: Number(start), text: text.slice(header[0].length) });
  }
  return [...bySource.values()].map((chunks) =>
    chunks.sort((a, b) => a.start - b.start).map((chunk) => chunk.text).join('\n')
  );
}

const groups = {};
let count = 0;
for (const corpus of fileCorpora()) {
for (const match of corpus.matchAll(/```json\n(\{"id":[^\n]+\})\n```/g)) {
  const vector = JSON.parse(match[1]);
  const computed = computeVector(vector);
  assert.equal(
    computed,
    vector.expected,
    `${vector.id}: recomputed ${computed} but the packed vector says ${vector.expected}`
  );
  groups[vector.group] = (groups[vector.group] ?? 0) + 1;
  count += 1;
}
}
assert.ok(count >= 38, `expected at least 38 vectors, found ${count}`);
assert.equal(Object.keys(groups).length >= 6, true, 'expected all six families');

console.log(
  JSON.stringify({ ok: true, vectorsRecomputed: count, families: groups }, null, 2)
);
