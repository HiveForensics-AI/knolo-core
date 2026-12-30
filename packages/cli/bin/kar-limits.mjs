import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  openSync,
  readSync,
  statSync,
} from 'node:fs';
import path from 'node:path';

/** Matches the CEG Source byte limit. JSON and YAML reads use this cap. */
export const KAR_CLI_MAX_TEXT_BYTES = 32 * 1024 * 1024;

/** Knowledge Image reads. Larger than source text, still bounded. */
export const KAR_CLI_MAX_IMAGE_BYTES = 512 * 1024 * 1024;

const CHUNK_BYTES = 65536;

export function resolveUserPath(file) {
  if (
    typeof file !== 'string' ||
    file.trim().length === 0 ||
    file.includes('\0')
  ) {
    throw new Error(
      'KAR_INPUT_PATH_INVALID: file path must be a non-empty string without NUL bytes.'
    );
  }
  return path.resolve(process.cwd(), file);
}

/**
 * Read a user-supplied CLI path after checking it is a regular file under the cap.
 * The caller chooses the path. This does not sandbox `..`. It refuses oversized inputs.
 */
export function readBounded(file, maxBytes) {
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    Object.is(maxBytes, -0) ||
    maxBytes < 0
  ) {
    throw new Error(
      'KAR_INPUT_LIMIT_INVALID: maxBytes must be a non-negative safe integer.'
    );
  }
  const resolved = resolveUserPath(file);
  const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
  let fd;
  try {
    fd = openSync(resolved, openFlags);
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : undefined;
    if (code === 'EISDIR' || code === 'EPERM') {
      let info;
      try {
        info = statSync(resolved);
      } catch {
        throw error;
      }
      if (!info.isFile()) throw new Error(`KAR_INPUT_NOT_A_FILE: ${file}`);
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error(`KAR_INPUT_NOT_A_FILE: ${file}`);
    if (stat.size > maxBytes) {
      throw new Error(
        `KAR_INPUT_TOO_LARGE: ${file} is ${stat.size} bytes; limit is ${maxBytes}.`
      );
    }
    const scratch = Buffer.alloc(Math.min(CHUNK_BYTES, maxBytes + 1));
    const chunks = [];
    let total = 0;
    while (true) {
      const want = Math.min(scratch.length, maxBytes - total + 1);
      const bytesRead = readSync(fd, scratch, 0, want, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(
          `KAR_INPUT_TOO_LARGE: ${file} exceeds limit of ${maxBytes} bytes.`
        );
      }
      chunks.push(Buffer.from(scratch.subarray(0, bytesRead)));
    }
    return Buffer.concat(chunks, total);
  } finally {
    closeSync(fd);
  }
}

// Fatal, like the other CLI readers: an invalid byte must fail the command, not
// become U+FFFD in a graph, plan or composition that is then hashed or built.
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function readBoundedText(file, maxBytes = KAR_CLI_MAX_TEXT_BYTES) {
  const bytes = readBounded(file, maxBytes);
  try {
    return UTF8_DECODER.decode(bytes);
  } catch (error) {
    // A fatal decode throws a TypeError for invalid UTF-8; anything else is not an encoding error.
    if (!(error instanceof TypeError)) throw error;
    throw new Error(`KAR_INPUT_NOT_UTF8: ${file} is not valid UTF-8.`, {
      cause: error,
    });
  }
}

export function readBoundedJson(file, maxBytes = KAR_CLI_MAX_TEXT_BYTES) {
  return JSON.parse(readBoundedText(file, maxBytes));
}
