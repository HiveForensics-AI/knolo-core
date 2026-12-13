import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloOpenAIAgentsConfig } from './config.js';
import { assertSafeJsonStructure, isPlainJsonObject } from './evidence.js';

const READ_CHUNK_BYTES = 64 * 1024;
const OPEN_READ_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export type BoundedFileReadErrorCode = 'NOT_REGULAR_FILE' | 'TOO_LARGE';

export class BoundedFileReadError extends Error {
  readonly code: BoundedFileReadErrorCode;

  constructor(code: BoundedFileReadErrorCode, message: string) {
    super(message);
    this.name = 'BoundedFileReadError';
    this.code = code;
  }
}

export type BoundedFileHandle = {
  stat(options: { bigint: true }): Promise<{ isFile(): boolean; size: bigint }>;
  read(
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null
  ): Promise<{ bytesRead: number }>;
  close(): Promise<void>;
};

export type OpenBoundedFile = (
  filePath: string,
  flags: number
) => Promise<BoundedFileHandle>;

export async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  options: {
    notRegularFileMessage: string;
    tooLargeMessage: string;
    openFile?: OpenBoundedFile;
  }
): Promise<Uint8Array> {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes === Number.MAX_SAFE_INTEGER
  ) {
    throw new BoundedFileReadError('TOO_LARGE', options.tooLargeMessage);
  }
  const openFile = options.openFile ?? ((target, flags) => open(target, flags));
  let handle: BoundedFileHandle;
  try {
    handle = await openFile(filePath, OPEN_READ_FLAGS);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'EISDIR'
    ) {
      throw new BoundedFileReadError(
        'NOT_REGULAR_FILE',
        options.notRegularFileMessage
      );
    }
    throw error;
  }

  let primaryError: unknown;
  try {
    const metadata = await handle.stat({ bigint: true });
    if (!metadata.isFile() || metadata.size < 0n) {
      throw new BoundedFileReadError(
        'NOT_REGULAR_FILE',
        options.notRegularFileMessage
      );
    }
    if (metadata.size > BigInt(maxBytes)) {
      throw new BoundedFileReadError('TOO_LARGE', options.tooLargeMessage);
    }

    const chunks: Uint8Array[] = [];
    let totalRead = 0;
    const readCap = maxBytes + 1;
    const scratch = Buffer.alloc(Math.min(READ_CHUNK_BYTES, readCap));
    while (totalRead < readCap) {
      const toRead = Math.min(scratch.length, readCap - totalRead);
      const { bytesRead } = await handle.read(scratch, 0, toRead, null);
      if (
        !Number.isSafeInteger(bytesRead) ||
        bytesRead < 0 ||
        bytesRead > toRead
      ) {
        throw new Error('Invalid byte count returned while reading file.');
      }
      if (bytesRead === 0) break;
      totalRead += bytesRead;
      if (totalRead > maxBytes) {
        throw new BoundedFileReadError('TOO_LARGE', options.tooLargeMessage);
      }
      chunks.push(new Uint8Array(scratch.subarray(0, bytesRead)));
    }

    if (chunks.length === 0) return new Uint8Array(0);
    if (chunks.length === 1) return chunks[0];
    const out = new Uint8Array(totalRead);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    try {
      await handle.close();
    } catch (closeError) {
      if (primaryError === undefined) throw closeError;
    }
  }
}

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

export async function pinConfiguredGraphs(
  config: KnoloOpenAIAgentsConfig,
  service: KnoloOpenClawService,
  agentId = config.agentId,
  maxGraphBytes = config.maxImageBytes
): Promise<Map<string, PinnedKarGraph>> {
  const pinned = new Map<string, PinnedKarGraph>();
  const seenMountIds = new Set<string>();
  for (const mount of config.mounts) {
    if (seenMountIds.has(mount.id)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Duplicate KAR graph mount ${mount.id}.`
      );
    }
    seenMountIds.add(mount.id);
    if (!mount.kar || !mount.agents.includes(agentId)) continue;
    if (
      typeof mount.kar.graphPath !== 'string' ||
      !path.isAbsolute(mount.kar.graphPath)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph path for ${mount.id} must be absolute.`
      );
    }
    if (
      typeof mount.kar.graphSha256 !== 'string' ||
      !SHA256_PATTERN.test(mount.kar.graphSha256)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph pin for ${mount.id} is invalid.`
      );
    }
    const authorized = service.readAuthorizedMount(mount.id, { agentId });
    let bytes: Uint8Array;
    try {
      bytes = await readBoundedRegularFile(mount.kar.graphPath, maxGraphBytes, {
        notRegularFileMessage: 'KAR graph must be a regular file',
        tooLargeMessage: `KAR graph must be no larger than ${maxGraphBytes} bytes`,
      });
    } catch (error) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read KAR graph for ${mount.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
    const graphSha256 = createHash('sha256').update(bytes).digest('hex');
    if (graphSha256 !== mount.kar.graphSha256) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} does not match its SHA-256 pin.`
      );
    }
    let text: string;
    try {
      text = utf8Decoder.decode(bytes);
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not valid UTF-8.`
      );
    }
    let graph: unknown;
    try {
      graph = JSON.parse(text) as unknown;
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not valid JSON.`
      );
    }
    try {
      if (!isPlainJsonObject(graph)) {
        throw new Error('KAR graph must be a JSON object.');
      }
      assertSafeJsonStructure('KAR graph', graph, maxGraphBytes);
    } catch (error) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} has unsafe JSON structure: ${
          error instanceof Error ? error.message : 'invalid JSON'
        }`
      );
    }
    try {
      const session = createKarSession({ image: authorized.image, graph });
      pinned.set(mount.id, {
        mountId: mount.id,
        graph,
        graphSha256,
        session,
      });
    } catch (error) {
      const detail =
        error instanceof KarError || error instanceof Error
          ? error.message
          : 'KAR graph is not bound.';
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not bound to the pinned image: ${detail}`
      );
    }
  }
  return pinned;
}
