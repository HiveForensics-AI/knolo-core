import { statSync } from 'node:fs';

/**
 * The error of a store that could not be opened from its file. The decoders do
 * not know which file they read, so this adds its path, and says when the file
 * is empty. An error that already names the file stays as it is.
 */
export function storeFileError(
  error: unknown,
  store: string,
  filePath: string
): unknown {
  if (!(error instanceof Error) || 'code' in error) return error;
  if (error.message.endsWith(`: ${filePath}.`)) return error;
  let empty = false;
  try {
    empty = statSync(filePath).size === 0;
  } catch {
    // The path alone is enough.
  }
  return new Error(
    `${error.message} ${
      empty
        ? `The file of the ${store} is empty: ${filePath}.`
        : `The ${store} could not be opened from ${filePath}.`
    }`
  );
}
