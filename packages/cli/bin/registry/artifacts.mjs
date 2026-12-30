import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { assertSafeRemoteUrl } from './url-safety.mjs';

export const MAX_ARTIFACT_BYTES = 250 * 1024 * 1024;

export async function downloadBlobToTemp(url, {
  tempDir,
  expectedSize = 0,
  fetchImpl = globalThis.fetch,
} = {}) {
  const initialUrl = assertSafeRemoteUrl(url, 'Blob URL');
  if (typeof fetchImpl !== 'function') {
    throw new Error('This Node runtime does not provide fetch.');
  }
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 0) {
    throw new Error('Manifest sizeBytes is invalid.');
  }
  if (expectedSize > MAX_ARTIFACT_BYTES) {
    throw new Error('Artifact exceeds Hub’s 250 MB limit.');
  }

  let response;
  let currentUrl = initialUrl;
  const maxRedirects = 5;
  try {
    for (let redirects = 0; ; redirects += 1) {
      response = await fetchImpl(currentUrl, { method: 'GET', redirect: 'manual' });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (redirects >= maxRedirects) {
          try {
            void Promise.resolve(response.body?.cancel?.()).catch(() => {});
          } catch {}
          throw new Error('Too many redirects while downloading artifact.');
        }
        const location =
          response.headers?.get?.('location') ??
          response.headers?.get?.('Location') ??
          response.headers?.location;
        if (!location || typeof location !== 'string') {
          try {
            void Promise.resolve(response.body?.cancel?.()).catch(() => {});
          } catch {}
          throw new Error('Artifact download redirect missing Location header.');
        }
        try {
          void Promise.resolve(response.body?.cancel?.()).catch(() => {});
        } catch {}
        let next;
        try {
          next = new URL(location, currentUrl);
        } catch {
          throw new Error('Artifact download redirect URL is invalid.');
        }
        currentUrl = assertSafeRemoteUrl(next, 'Blob redirect URL');
        continue;
      }
      break;
    }
  } catch (error) {
    if (error instanceof Error && error.message) throw error;
    throw new Error(`Could not download artifact from ${initialUrl.origin}.`, { cause: error });
  }

  let contentLength;
  try {
    if (!response.ok) {
      const detail = await safeResponseText(response);
      throw new Error(
        `Artifact download failed with HTTP ${response.status}${detail ? `: ${detail}` : '.'}`
      );
    }
    if (response.url) {
      assertSafeRemoteUrl(response.url, 'Blob redirect URL');
    }

    contentLength = readContentLength(response);
    if (contentLength !== undefined && contentLength > MAX_ARTIFACT_BYTES) {
      throw new Error('Artifact exceeds Hub’s 250 MB limit.');
    }
    if (expectedSize > 0 && contentLength !== undefined && contentLength !== expectedSize) {
      throw new Error(
        `Artifact Content-Length ${contentLength} does not match manifest sizeBytes ${expectedSize}.`
      );
    }

    await mkdir(tempDir, { recursive: true });
  } catch (error) {
    try {
      void Promise.resolve(response.body?.cancel?.()).catch(() => {});
    } catch {
      // Preserve original validation or filesystem error.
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
    await pipeline(input, meter, output);
  } catch (error) {
    input?.destroy();
    output?.destroy();
    await unlink(tempPath).catch(() => {});
    throw error;
  }

  if (expectedSize > 0 && sizeBytes !== expectedSize) {
    await unlink(tempPath).catch(() => {});
    throw new Error(
      `Artifact body length ${sizeBytes} does not match manifest sizeBytes ${expectedSize}.`
    );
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
  const raw =
    response.headers?.get?.('content-length') ??
    response.headers?.['content-length'] ??
    response.headers?.['Content-Length'];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Artifact Content-Length is invalid.');
  }
  return value;
}

async function safeResponseText(response) {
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
        void Promise.resolve(reader.cancel()).catch(() => {});
      } catch {}
      try {
        reader.releaseLock();
      } catch {}
    }
  }
}
