import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const MAX_ARTIFACT_BYTES = 250 * 1024 * 1024;

const HAS_OWN = Object.prototype.hasOwnProperty;

function isPlainOptions(value) {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
  try { Date.prototype.getTime.call(value); return false; } catch {}
  try { RegExp.prototype.exec.call(value, ''); return false; } catch {}
  try { Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get?.call(value); return false; } catch {}
  try { Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get?.call(value); return false; } catch {}
  return true;
}

export async function downloadBlobToTemp(url, options = {}) {
  if (typeof url !== 'string' || url.includes('\0')) {
    throw new Error('Blob URL must be a valid HTTPS URL string.');
  }
  if (!isPlainOptions(options)) {
    throw new Error('downloadBlobToTemp options must be a plain object.');
  }
  const tempDir = HAS_OWN.call(options, 'tempDir') ? options.tempDir : undefined;
  const rawExpectedSize = HAS_OWN.call(options, 'expectedSize') ? options.expectedSize : undefined;
  const expectedSize = rawExpectedSize === undefined ? 0 : rawExpectedSize;
  const rawFetchImpl = HAS_OWN.call(options, 'fetchImpl') ? options.fetchImpl : undefined;
  const fetchImpl = rawFetchImpl === undefined ? globalThis.fetch : rawFetchImpl;
  if (typeof tempDir !== 'string' || !tempDir.trim() || tempDir.includes('\0')) {
    throw new Error('downloadBlobToTemp tempDir must be a non-empty string.');
  }
  const blobUrl = new URL(url);
  if (blobUrl.protocol !== 'https:') throw new Error('Blob URL must use HTTPS.');
  if (typeof fetchImpl !== 'function') throw new Error('This Node runtime does not provide fetch.');
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 0 || Object.is(expectedSize, -0)) {
    throw new Error('Manifest sizeBytes is invalid.');
  }
  if (expectedSize > MAX_ARTIFACT_BYTES) throw new Error('Artifact exceeds Hub’s 250 MB limit.');

  let response;
  try {
    response = await fetchImpl(blobUrl, { method: 'GET', redirect: 'follow' });
  } catch (error) {
    throw new Error(`Could not download artifact from ${blobUrl.origin}.`, { cause: error });
  }

  let contentLength;
  try {
    if (!response.ok) {
      const detail = await safeResponseText(response);
      throw new Error(`Artifact download failed with HTTP ${response.status}${detail ? `: ${detail}` : '.'}`);
    }
    if (response.url) {
      const finalUrl = new URL(response.url);
      if (finalUrl.protocol !== 'https:') throw new Error('Blob redirect must remain HTTPS.');
    }

    contentLength = readContentLength(response);
    if (contentLength !== undefined && contentLength > MAX_ARTIFACT_BYTES) {
      throw new Error('Artifact exceeds Hub’s 250 MB limit.');
    }
    if (expectedSize > 0 && contentLength !== undefined && contentLength !== expectedSize) {
      throw new Error(`Artifact Content-Length ${contentLength} does not match manifest sizeBytes ${expectedSize}.`);
    }

    await mkdir(tempDir, { recursive: true });
  } catch (error) {
    // Validation and directory failures happen before pipeline owns the body.
    // Cancel it explicitly so an unconsumed response cannot retain a connection.
    try {
      // A custom body may never settle cancellation; still report the failure.
      void Promise.resolve(response.body?.cancel?.()).catch(() => {});
    } catch {
      // Preserve the original validation or filesystem error.
    }
    throw error;
  }
  const tempPath = path.join(tempDir, `.download-${randomUUID()}.tmp`);
  const hash = createHash('sha256');
  let sizeBytes = 0;
  let input;
  let output;

  try {
    if (response.body && typeof response.body.getReader === 'function') {
      input = Readable.fromWeb(response.body);
    } else if (typeof response.arrayBuffer === 'function') {
      const bytes = Buffer.from(await response.arrayBuffer());
      input = Readable.from([bytes]);
    } else {
      throw new Error('Artifact response did not provide a readable body.');
    }
    const meter = new Transform({
      transform(chunk, encoding, done) {
        const bytes = Buffer.from(chunk);
        sizeBytes += bytes.length;
        if (sizeBytes > MAX_ARTIFACT_BYTES) {
          done(new Error('Artifact exceeds Hub’s 250 MB limit.'));
          return;
        }
        hash.update(bytes);
        done(null, bytes);
      },
    });
    output = createWriteStream(tempPath, { flags: 'wx', mode: 0o600 });
    // Keep input and output errors observed even between chunks. pipeline
    // cancels a stalled reader and closes the file before cleanup on failure.
    await pipeline(input, meter, output);
  } catch (error) {
    input?.destroy();
    output?.destroy();
    await unlink(tempPath).catch(() => {});
    throw error;
  }

  if (expectedSize > 0 && sizeBytes !== expectedSize) {
    await unlink(tempPath).catch(() => {});
    throw new Error(`Artifact body length ${sizeBytes} does not match manifest sizeBytes ${expectedSize}.`);
  }

  await chmod(tempPath, 0o600);
  return { tempPath, sizeBytes, sha256: hash.digest('hex'), contentLength };
}

export async function readArtifact(tempPath) {
  return new Uint8Array(await readFile(tempPath));
}

export async function installCachedArtifact(tempPath, cachePath) {
  const stagedPath = await stageCachedArtifact(tempPath, cachePath);
  try {
    await rename(stagedPath, cachePath);
    await chmod(cachePath, 0o644);
    return cachePath;
  } finally {
    await unlink(stagedPath).catch(() => {});
  }
}

export async function stageCachedArtifact(sourcePath, cachePath) {
  await mkdir(path.dirname(cachePath), { recursive: true });
  const stagedPath = `${cachePath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await copyFile(sourcePath, stagedPath);
    await chmod(stagedPath, 0o644);
    return stagedPath;
  } catch (error) {
    await unlink(stagedPath).catch(() => {});
    throw error;
  }
}

function readContentLength(response) {
  const raw = response.headers?.get?.('content-length') ?? response.headers?.['content-length'] ?? response.headers?.['Content-Length'];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Artifact Content-Length is invalid.');
  return value;
}

async function safeResponseText(response) {
  // A known HTTP failure must not wait indefinitely for optional diagnostics.
  // Bound both the diagnostic prefix and the time spent waiting for it.
  const maxBytes = 4096;
  let text = '';
  let reader;
  let timer;
  try {
    reader = response.body?.getReader?.();
    await Promise.race([
      (async () => {
        if (!reader) {
          text = String((await response.text()) || '').slice(0, maxBytes);
          return;
        }
        const decoder = new TextDecoder();
        let bytes = 0;
        for (let reads = 0; bytes < maxBytes && reads < maxBytes; reads += 1) {
          const { value, done } = await reader.read();
          if (done) break;
          const prefix = value.subarray(0, maxBytes - bytes);
          bytes += prefix.byteLength;
          text += decoder.decode(prefix, { stream: true });
        }
        text += decoder.decode();
      })(),
      new Promise((resolve) => {
        timer = setTimeout(resolve, 1000);
      }),
    ]);
    return text.replace(/\s+/g, ' ').slice(0, 240);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
    if (reader) {
      try {
        // Pending or failed cancellation cannot replace or delay HTTP status.
        void Promise.resolve(reader.cancel()).catch(() => {});
      } catch {}
      try {
        reader.releaseLock();
      } catch {}
    }
  }
}
