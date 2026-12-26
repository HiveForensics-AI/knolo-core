#!/usr/bin/env node
/**
 * Host adapter for a persona pack.
 * Knolo core does not call a model. The host owns the endpoint.
 */
import { answerPersona } from '../../packages/cli/bin/persona.mjs';

function formatError(error) {
  if (error instanceof Error && typeof error.message === 'string') {
    return error.message;
  }
  if (typeof error === 'symbol') return error.toString();
  try {
    return String(error);
  } catch {
    return 'Unknown error';
  }
}

try {
  const result = await answerPersona(process.argv.slice(2));
  if (Number.isInteger(result?.exitCode) && result.exitCode !== 0) {
    process.exitCode = result.exitCode;
  }
} catch (error) {
  console.error(formatError(error));
  process.exitCode = 1;
}
