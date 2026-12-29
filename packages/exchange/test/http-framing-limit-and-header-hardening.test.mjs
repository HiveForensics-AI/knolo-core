import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  headerValue,
  httpsJson,
  readLimitedBody,
  requestHostname,
} from '../dist/http.js';

function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, content) {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items) {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items) {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(num) {
  const bytes = [];
  let n = num;
  if (n === 0) bytes.push(0);
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  if (bytes[0] & 0x80) bytes.unshift(0);
  return derTag(0x02, Buffer.from(bytes));
}

function derOid(oid) {
  const parts = oid.split('.').map(Number);
  const out = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i += 1) {
    let v = parts[i];
    const enc = [v & 0x7f];
    v >>= 7;
    while (v > 0) {
      enc.unshift(0x80 | (v & 0x7f));
      v >>= 7;
    }
    out.push(...enc);
  }
  return derTag(0x06, Buffer.from(out));
}

function derBitString(buf) {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOctetString(buf) {
  return derTag(0x04, buf);
}

function derUtf8(str) {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derUtcTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const s =
    pad(date.getUTCFullYear() % 100) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z';
  return derTag(0x17, Buffer.from(s, 'ascii'));
}

function createSelfSignedLocalhostCert() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const sha256WithRsa = derSeq(
    derOid('1.2.840.113549.1.1.11'),
    derTag(0x05, Buffer.alloc(0))
  );
  const name = derSeq(derSet(derSeq(derOid('2.5.4.3'), derUtf8('localhost'))));
  const now = new Date(Date.now() - 60_000);
  const later = new Date(Date.now() + 30 * 86_400_000);
  const sanValue = derSeq(
    derTag(0x82, Buffer.from('localhost', 'ascii')),
    derTag(0x87, Buffer.from([127, 0, 0, 1]))
  );
  const sanExt = derSeq(derOid('2.5.29.17'), derOctetString(sanValue));
  const basicExt = derSeq(
    derOid('2.5.29.19'),
    derTag(0x01, Buffer.from([0xff])),
    derOctetString(derSeq(derTag(0x01, Buffer.from([0xff]))))
  );
  const extensions = derTag(0xa3, derSeq(basicExt, sanExt));
  const tbs = derSeq(
    derTag(0xa0, derInt(2)),
    derInt(1),
    sha256WithRsa,
    name,
    derSeq(derUtcTime(now), derUtcTime(later)),
    name,
    spki,
    extensions
  );
  const signature = sign('sha256', tbs, privateKey);
  const certDer = derSeq(tbs, sha256WithRsa, derBitString(signature));
  const b64 = certDer
    .toString('base64')
    .match(/.{1,64}/g)
    .join('\n');
  return {
    certPem: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
    keyPem,
  };
}

test('W8-BUG-03: headerValue handles revoked Proxies, mixed-case keys, and non-string values safely', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.equal(headerValue(revoked, 'content-type'), undefined);
  assert.equal(headerValue({ 'x-test': revoked }, 'x-test'), undefined);
  assert.equal(
    headerValue({ 'Content-Type': 'application/json' }, 'content-type'),
    'application/json'
  );
  assert.equal(
    headerValue({ 'X-Custom': ['first', 'second'] }, 'x-custom'),
    'first'
  );
  assert.equal(headerValue({ 'x-num': 123 }, 'x-num'), undefined);
  assert.equal(headerValue({ 'x-arr-num': [123] }, 'x-arr-num'), undefined);
  const sparse = new Array(1);
  assert.equal(headerValue({ 'x-sparse': sparse }, 'x-sparse'), undefined);
});

test('W8-BUG-03: requestHostname handles non-string inputs without throwing', () => {
  assert.equal(requestHostname(null), '');
  assert.equal(requestHostname(undefined), '');
  assert.equal(requestHostname(123), '');
  assert.equal(requestHostname('[::1]'), '::1');
  assert.equal(requestHostname('example.com'), 'example.com');
});

test('W8-BUG-03: readLimitedBody settles and destroys response even when onLimit throws', async () => {
  const fakeRes = new EventEmitter();
  let destroyed = false;
  fakeRes.destroy = () => {
    destroyed = true;
  };

  const promise = readLimitedBody(fakeRes, 4, () => {
    throw new Error('boom-on-limit');
  });

  assert.doesNotThrow(() => {
    fakeRes.emit('data', Buffer.from('12345678'));
  });

  await assert.rejects(promise, /exceeds the size limit/);
  assert.equal(destroyed, true);

  const fakeRes2 = new EventEmitter();
  await assert.rejects(
    () => readLimitedBody(fakeRes2, -0),
    /positive safe integer/
  );
});

test('W8-BUG-03: httpsJson rejects framing overrides, CRLF/non-string headers, revoked Proxy options, and symlinked caPath', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-w8-http-'));
  let server;
  try {
    const { certPem, keyPem } = createSelfSignedLocalhostCert();
    const certPath = path.join(root, 'ca.crt');
    writeFileSync(certPath, certPem);

    let seenHeaders = null;
    server = createServer({ cert: certPem, key: keyPem }, (req, res) => {
      seenHeaders = { ...req.headers };
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const url = `https://127.0.0.1:${port}/test`;

    await assert.rejects(
      () =>
        httpsJson(url, {
          method: 'POST',
          body: new TextEncoder().encode('hello-world-bytes'),
          headers: { 'Content-Length': '99999' },
          caPath: certPath,
        }),
      /header/i
    );

    await assert.rejects(
      () =>
        httpsJson(url, {
          method: 'POST',
          body: new TextEncoder().encode('hello'),
          headers: { 'Transfer-Encoding': 'chunked' },
          caPath: certPath,
        }),
      /header/i
    );

    await assert.rejects(
      () =>
        httpsJson(url, {
          method: 'GET',
          range: 'bytes=0-10',
          headers: { Range: 'bytes=99-100' },
          caPath: certPath,
        }),
      /header/i
    );

    await assert.rejects(
      () =>
        httpsJson(url, {
          method: 'GET',
          headers: { 'x-bad': 'ok\r\nInjected: yes' },
          caPath: certPath,
        }),
      /header/i
    );
    await assert.rejects(
      () =>
        httpsJson(url, {
          method: 'GET',
          headers: { 'x-num': 42 },
          caPath: certPath,
        }),
      /header/i
    );
    await assert.rejects(
      () =>
        httpsJson(url, {
          method: 'GET',
          headers: { 'x-dup': 'a', 'X-Dup': 'b' },
          caPath: certPath,
        }),
      /duplicate/i
    );

    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    for (const badObj of [
      revoked,
      Object.setPrototypeOf(new Error('x'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(Promise.resolve(1), null),
      new Date(),
    ]) {
      await assert.rejects(() => httpsJson(url, badObj), /options/i);
      await assert.rejects(
        () => httpsJson(url, { method: 'GET', headers: badObj }),
        /headers/i
      );
    }

    const linkCa = path.join(root, 'ca-link.crt');
    let canSymlink = true;
    try {
      symlinkSync(certPath, linkCa);
    } catch {
      canSymlink = false;
    }
    if (canSymlink) {
      await assert.rejects(
        () => httpsJson(url, { method: 'GET', caPath: linkCa }),
        /regular file/i
      );
    }

    const body = new TextEncoder().encode('hello-17-byte-msg');
    const res = await httpsJson(url, {
      method: 'POST',
      body,
      range: 'bytes=0-10',
      headers: { 'X-Custom-Token': 'abc' },
      caPath: certPath,
    });
    assert.equal(res.status, 200);
    assert.equal(seenHeaders['content-length'], String(body.length));
    assert.equal(seenHeaders['range'], 'bytes=0-10');
    assert.equal(seenHeaders['x-custom-token'], 'abc');
  } finally {
    if (server) await new Promise((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});

test('W8-BUG-03: multi-chunk caPath reader copies each chunk before the next read (chunk 0 and trailing chunk preserved)', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-w8-http-ca-chunks-'));
  let server;
  try {
    const { certPem, keyPem } = createSelfSignedLocalhostCert();

    server = createServer({ cert: certPem, key: keyPem }, (req, res) => {
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const url = `https://127.0.0.1:${port}/ca-chunks`;

    // Build a >140 KiB CA bundle (3 reads of 65,536 B):
    // Case A: real CA cert in chunk 0, followed by >140 KiB of PEM comments.
    // Any buffer reuse across reads would clobber chunk 0 and break TLS verify.
    const commentPad = `# ${'c'.repeat(1020)}\n`.repeat(140);
    assert.ok(Buffer.byteLength(commentPad) > 135_000);
    const caFirstPath = path.join(root, 'ca-first.crt');
    writeFileSync(caFirstPath, `${certPem}${commentPad}`, 'utf8');
    const resFirst = await httpsJson(url, {
      method: 'GET',
      caPath: caFirstPath,
    });
    assert.equal(resFirst.status, 200);

    // Case B: >140 KiB of PEM comments first, real CA cert in final chunk.
    const caLastPath = path.join(root, 'ca-last.crt');
    writeFileSync(caLastPath, `${commentPad}${certPem}`, 'utf8');
    const resLast = await httpsJson(url, {
      method: 'GET',
      caPath: caLastPath,
    });
    assert.equal(resLast.status, 200);
  } finally {
    if (server) await new Promise((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});
