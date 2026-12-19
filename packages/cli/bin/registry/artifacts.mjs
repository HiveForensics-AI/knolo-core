import { createHash, randomUUID } from 'node:crypto';
import { safeFetch } from './url-safety.mjs';
import { createWriteStream } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const MAX_ARTIFACT_BYTES = 250 * 1024 * 1024;

export async function downloadBlobToTemp(url, {
  tempDir,
  expectedSize = 0,
  fetchImpl = globalThis.fetch,
  dnsLookup,
  connectDnsLookup,
} = {}) {
  const blobUrl = new URL(url);
  if (blobUrl.protocol !== 'https:') throw new Error('Blob URL must use HTTPS.');
  if (typeof fetchImpl !== 'function') throw new Error('This Node runtime does not provide fetch.');
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 0) throw new Error('Manifest sizeBytes is invalid.');
  if (expectedSize > MAX_ARTIFACT_BYTES) throw new Error('Artifact exceeds Hub’s 250 MB limit.');

  // Hard block on credentials embedded in the blob URL.
  if (blobUrl.username || blobUrl.password) {
    throw new Error('Blob URL must not contain credentials.');
  }

  let response;
  try {
    response = await safeFetch(
      blobUrl,
      { method: 'GET' },
      {
        fetchImpl,
        dnsLookup,
        connectDnsLookup,
        allowHttp: false,
        allowPrivate: false,
        allowLoopbackOrigin: false,
      },
    );
  } catch (error) {
    if (error && typeof error.code === 'string' && error.code.startsWith('ERR_UNSAFE')) throw error;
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
