// Copyright 2026 HiveForensics-AI/knolo-core contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const askUrl = pathToFileURL(
  path.join(repoRoot, 'packages/cli/bin/registry/ask.mjs')
).href;

function digest(excerpt) {
  return createHash('sha256').update(excerpt, 'utf8').digest('hex');
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

function sampleHit(excerpt) {
  return {
    publisher: 'hive',
    slug: 'refunds',
    version: '1.0.0',
    visibility: 'public',
    objectId: 'chunk-1',
    stateRoot: 'sha256-abc',
    imageSha256: 'ab'.repeat(32),
    heading: 'Refunds',
    excerpt,
    excerptSha256: digest(excerpt),
  };
}

function parseEnvFile(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    assert.ok(eq > 0, `Invalid env line: ${line}`);
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

const envText = await readFile(path.join(here, '.env.example'), 'utf8');
const envSample = parseEnvFile(envText);
assert.equal(envSample.KNOLO_MODEL_BASE_URL, 'https://api.aimlapi.com/v1');
assert.ok(envSample.KNOLO_MODEL && envSample.KNOLO_MODEL.length > 0);
assert.equal(envSample.KNOLO_MODEL_API_KEY, 'your_aimlapi_api_key_here');

const { runHubAsk } = await import(askUrl);
const excerpt = 'Customers may request a refund within 30 days.';

// 1. Default stays local Ollama when KNOLO_MODEL_BASE_URL is unset.
{
  const calls = [];
  const res = await runHubAsk(['what is the refund window?', '--all', '--model', 'llama3.2'], {
    env: {
      KNOLO_HUB_URL: 'https://fixture.example',
    },
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (String(url).includes('/api/v1/knowledge/query')) {
        return jsonResponse({ hits: [sampleHit(excerpt)] });
      }
      return jsonResponse({
        choices: [{ message: { content: 'Refunds are available for 30 days.' } }],
      });
    },
    print: () => {},
  });
  assert.equal(res.exitCode, 0);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'http://127.0.0.1:11434/v1/chat/completions');
}

// 2. AI/ML API endpoint override routes cleanly and isolates the API key from Hub.
{
  const calls = [];
  const printed = [];
  const fakeKey = 'test-only-placeholder-key';
  const res = await runHubAsk(['what is the refund window?', '--all'], {
    env: {
      KNOLO_HUB_URL: 'https://fixture.example',
      KNOLO_MODEL_BASE_URL: envSample.KNOLO_MODEL_BASE_URL,
      KNOLO_MODEL: envSample.KNOLO_MODEL,
      KNOLO_MODEL_API_KEY: fakeKey,
    },
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (String(url).includes('/api/v1/knowledge/query')) {
        return jsonResponse({ hits: [sampleHit(excerpt)] });
      }
      return jsonResponse({
        choices: [{ message: { content: 'Refunds are available for 30 days.' } }],
      });
    },
    print: (line) => printed.push(line),
  });

  assert.equal(res.exitCode, 0);
  assert.equal(calls.length, 2);
  const hubCall = calls[0];
  const modelCall = calls[1];
  assert.equal(new URL(hubCall.url).pathname, '/api/v1/knowledge/query');
  assert.equal(JSON.stringify(hubCall.options.headers).includes(fakeKey), false);
  assert.equal(modelCall.url, 'https://api.aimlapi.com/v1/chat/completions');
  assert.equal(modelCall.options.headers.authorization, `Bearer ${fakeKey}`);
  const modelBody = JSON.parse(modelCall.options.body);
  assert.equal(modelBody.model, envSample.KNOLO_MODEL);
  assert.match(modelBody.messages[1].content, /30 days/);
  assert.equal(printed[0], 'Refunds are available for 30 days.');
  assert.deepEqual(printed.slice(1), ['', 'Citations:', 'hive/refunds@1.0.0 chunk-1']);
}

console.log('aimlapi-ask smoke test passed (default Ollama + AI/ML API override verified).');
