/// <reference types="vitest/config" />

import fs from 'node:fs';
import path from 'node:path';

import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

type CanisterIdsFile = {
  knolo_knowledge?: Record<string, string | undefined>;
};

function readCanisterIds(exampleRoot: string): CanisterIdsFile | undefined {
  const canisterIdsPath = path.join(exampleRoot, '.dfx', 'local', 'canister_ids.json');
  if (!fs.existsSync(canisterIdsPath)) {
    return undefined;
  }

  const raw = fs.readFileSync(canisterIdsPath, 'utf8');
  return JSON.parse(raw) as CanisterIdsFile;
}

function safeIsArray(value: unknown): boolean {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function safeOwnString(record: Record<string, string | undefined>, key: string): string | undefined {
  try {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return undefined;
    }
    return trimValue(record[key]);
  } catch {
    return undefined;
  }
}

function trimValue(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function pickNetwork(env: Record<string, string | undefined>): string | undefined {
  return trimValue(env.VITE_DFX_NETWORK) ?? trimValue(env.DFX_NETWORK);
}

export function pickCanisterId(
  env: Record<string, string | undefined>,
  canisterIds: CanisterIdsFile | undefined,
  network: string | undefined
): string | undefined {
  const explicit = trimValue(env.VITE_KNOLO_CANISTER_ID);
  if (explicit) {
    return explicit;
  }
  const knowledge = canisterIds?.knolo_knowledge;
  if (!knowledge || typeof knowledge !== 'object' || safeIsArray(knowledge)) {
    return undefined;
  }
  if (network) {
    const matched = safeOwnString(knowledge, network);
    if (matched) {
      return matched;
    }
  }
  if (!network || network.toLowerCase() === 'local') {
    return safeOwnString(knowledge, 'local');
  }
  return undefined;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const exampleRoot = path.resolve(__dirname, '..');
  const network = pickNetwork(env);
  const canisterId = pickCanisterId(env, readCanisterIds(exampleRoot), network);

  return {
    plugins: [react()],
    define: {
      __KNOLO_CANISTER_ID__: canisterId ? JSON.stringify(canisterId) : 'undefined',
      __KNOLO_DFX_NETWORK__: network ? JSON.stringify(network) : 'undefined',
    },
    server: {
      fs: {
        allow: [exampleRoot],
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
