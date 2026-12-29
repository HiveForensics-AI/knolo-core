import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants, createWriteStream } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const MAX_ARTIFACT_BYTES = 250 * 1024 * 1024;

export async function downloadBlobToTemp(url, {
  tempDir,
  expectedSize = 0,
  fetchImpl = globalThis.fetch,
} = {}) {
  const blobUrl = new URL(url);
  if (blobUrl.protocol !== 'https:') throw new Error('Blob URL must use HTTPS.');
  if (typeof fetchImpl !== 'function') throw new Error('This Node runtime does not provide fetch.');
  if (!Number.isSafeInteger(expectedSize) || Object.is(expectedSize, -0) || expectedSize < 0) throw new Error('Manifest sizeBytes is invalid.');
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const READ_CHUNK_BYTES = 65536;

function assertValidArtifactPath(filePath, label) {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new Error(`${label} must be a non-empty string without NUL bytes.`);
  }
  return filePath;
}

export async function readArtifact(tempPath) {
  assertValidArtifactPath(tempPath, 'Artifact path');
  const linkInfo = await lstat(tempPath);
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) {
    throw new Error('Artifact path must be a regular file.');
  }
  const openFlags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NONBLOCK ?? 0) |
    (fsConstants.O_NOFOLLOW ?? 0);
  let handle;
  try {
    handle = await open(tempPath, openFlags);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ELOOP') {
      throw new Error('Artifact path must be a regular file.');
    }
    throw error;
  }
  try {
    const info = await handle.stat({ bigint: true });
    if (!info.isFile()) {
      throw new Error('Artifact path must be a regular file.');
    }
    if (info.size > BigInt(MAX_ARTIFACT_BYTES)) {
      throw new Error("Artifact exceeds Hub's 250 MB limit.");
    }
    const chunks = [];
    let total = 0;
    const scratch = new Uint8Array(READ_CHUNK_BYTES);
    while (true) {
      const remaining = MAX_ARTIFACT_BYTES - total;
      const want = Math.min(scratch.byteLength, remaining + 1);
      const { bytesRead } = await handle.read(scratch, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_ARTIFACT_BYTES) {
        throw new Error("Artifact exceeds Hub's 250 MB limit.");
      }
      const part = new Uint8Array(bytesRead);
      part.set(scratch.subarray(0, bytesRead));
      chunks.push(part);
    }
    const copy = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      copy.set(part, offset);
      offset += part.byteLength;
    }
    return copy;
  } finally {
    await handle.close();
  }
}

export async function installCachedArtifact(tempPath, cachePath) {
  assertValidArtifactPath(tempPath, 'Artifact source path');
  assertValidArtifactPath(cachePath, 'Artifact cache path');
  try {
    const existing = await lstat(cachePath);
    if (existing.isSymbolicLink()) {
      throw new Error('Refusing to overwrite symlink at artifact cache path.');
    }
    if (existing.isDirectory()) {
      throw new Error('Refusing to overwrite directory at artifact cache path.');
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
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
  assertValidArtifactPath(sourcePath, 'Artifact source path');
  assertValidArtifactPath(cachePath, 'Artifact cache path');
  const info = await lstat(sourcePath);
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new Error('Artifact source path must be a regular file.');
  }
  if (info.size > MAX_ARTIFACT_BYTES) {
    throw new Error("Artifact exceeds Hub's 250 MB limit.");
  }
  await mkdir(path.dirname(cachePath), { recursive: true });
  const stagedPath = `${cachePath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await copyFile(sourcePath, stagedPath, fsConstants.COPYFILE_EXCL);
    await chmod(stagedPath, 0o644);
    return stagedPath;
  } catch (error) {
    await unlink(stagedPath).catch(() => {});
    throw error;
  }
}

function readContentLength(response) {
  let raw;
  try {
    const headers =
      response && typeof response === 'object' ? response.headers : undefined;
    if (headers && typeof headers === 'object') {
      const getter = headers.get;
      if (typeof getter === 'function') {
        raw = Reflect.apply(getter, headers, ['content-length']);
      } else if (Reflect.apply(HAS_OWN, headers, ['content-length'])) {
        raw = headers['content-length'];
      } else if (Reflect.apply(HAS_OWN, headers, ['Content-Length'])) {
        raw = headers['Content-Length'];
      }
    }
  } catch {
    throw new Error('Artifact Content-Length is invalid.');
  }
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'number') {
    if (Object.is(raw, -0) || !Number.isSafeInteger(raw) || raw < 0) {
      throw new Error('Artifact Content-Length is invalid.');
    }
    return raw;
  }
  if (typeof raw !== 'string') {
    throw new Error('Artifact Content-Length is invalid.');
  }
  const text = raw.trim();
  if (text === '') return undefined;
  if (!/^\d+$/.test(text)) {
    throw new Error('Artifact Content-Length is invalid.');
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) {
    throw new Error('Artifact Content-Length is invalid.');
  }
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
