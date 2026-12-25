/**
 * Host-neutral Knolo operations used by the DeepSeek Harness adapter.
 *
 * This module deliberately has no dependency on DSH, so the same read-only
 * operations can be tested with Node's built-in test runner.
 */

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { loadKnoloMcpConfigFile } from '@knolo/mcp';
import { KnoloOpenClawService, citeReceiptBundle } from '@knolo/tools';

const MAX_BUNDLE_BYTES = 16 * 1024 * 1024;
const MAX_IMAGE_BYTES = 250 * 1024 * 1024;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export class KnoloAdapterError extends Error {
  constructor(message, code = 'KNOLO_ADAPTER_ERROR') {
    super(message);
    this.name = 'KnoloAdapterError';
    this.code = code;
  }
}

/**
 * Convert the validated MCP JSON configuration into the host-neutral service
 * configuration. Rebuild commands and KAR graph tools are MCP-only features;
 * fail explicitly instead of silently ignoring them.
 */
export function toPluginConfig(config) {
  if (config.autoRebuild !== undefined) {
    throw new KnoloAdapterError(
      'The dsh-knolo adapter does not run autoRebuild commands. Remove autoRebuild from the Knolo config used by this plugin.',
      'KNOLO_UNSUPPORTED_CONFIG',
    );
  }
  if (config.mounts.some((mount) => mount.kar !== undefined)) {
    throw new KnoloAdapterError(
      'The dsh-knolo adapter does not expose KAR graph tools. Remove kar mounts from the Knolo config used by this plugin.',
      'KNOLO_UNSUPPORTED_CONFIG',
    );
  }
  return {
    ...(config.grokHome ? { grokHome: config.grokHome } : {}),
    mounts: config.mounts.map((mount) => ({
      id: mount.id,
      path: mount.path,
      sha256: mount.sha256,
      stateRoot: mount.stateRoot,
      policyPath: mount.policyPath,
      agents: mount.agents,
      principal: mount.principal,
      ...(mount.kite ? { kite: true } : {}),
      ...(mount.builtAt ? { builtAt: mount.builtAt } : {}),
      ...(mount.sourceDigest ? { sourceDigest: mount.sourceDigest } : {}),
      ...(mount.sourceRoots ? { sourceRoots: mount.sourceRoots } : {}),
    })),
    auditDir: config.auditDir,
    maxImageBytes: config.maxImageBytes,
    maxHits: config.maxHits,
    maxExcerptBytes: config.maxExcerptBytes,
    maxQueryBytes: config.maxQueryBytes,
    maxAuditRecords: config.maxAuditRecords,
    maxAuditBytes: config.maxAuditBytes,
  };
}

function requireAbsolutePath(value, field) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new KnoloAdapterError(`${field} must be a non-empty absolute file path.`, 'KNOLO_PATH_INVALID');
  }
  if (!path.isAbsolute(value)) {
    throw new KnoloAdapterError(`${field} must be an absolute file path: ${value}`, 'KNOLO_PATH_INVALID');
  }
  return value;
}

async function readLocalFile(filePath, label, maxBytes) {
  let info;
  try {
    info = await stat(filePath);
  } catch (error) {
    throw new KnoloAdapterError(
      `Could not inspect ${label}: ${error instanceof Error ? error.message : String(error)}`,
      'KNOLO_FILE_READ_FAILED',
    );
  }
  if (!info.isFile()) {
    throw new KnoloAdapterError(`${label} is not a regular file: ${filePath}`, 'KNOLO_FILE_INVALID');
  }
  if (info.size > maxBytes) {
    throw new KnoloAdapterError(`${label} exceeds the ${maxBytes}-byte limit.`, 'KNOLO_FILE_TOO_LARGE');
  }
  let bytes;
  try {
    bytes = await readFile(filePath);
  } catch (error) {
    throw new KnoloAdapterError(
      `Could not read ${label}: ${error instanceof Error ? error.message : String(error)}`,
      'KNOLO_FILE_READ_FAILED',
    );
  }
  if (bytes.byteLength > maxBytes) {
    throw new KnoloAdapterError(`${label} exceeds the ${maxBytes}-byte limit.`, 'KNOLO_FILE_TOO_LARGE');
  }
  return bytes;
}

/**
 * Create a lazy adapter over one existing Knolo MCP JSON configuration.
 *
 * The service is not created at module import or DSH activation time. A
 * missing/invalid configuration is reported only when a service-backed tool
 * is called. `knolo_receipt_cite` is pure and does not require a service.
 */
export function createKnoloAdapter(options = {}) {
  const env = options.env ?? process.env;
  let sessionPromise;

  function configuredPath() {
    const candidate = options.configPath ?? env.KNOLO_MCP_CONFIG;
    if (candidate === undefined || candidate === '') {
      throw new KnoloAdapterError(
        'Knolo is not configured. Set configPath in the dsh-knolo plugin row or KNOLO_MCP_CONFIG in the DSH process environment.',
        'KNOLO_CONFIG_REQUIRED',
      );
    }
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) {
      throw new KnoloAdapterError(
        'The Knolo config path must be an absolute file path.',
        'KNOLO_CONFIG_PATH_INVALID',
      );
    }
    return candidate;
  }

  function getSession() {
    if (sessionPromise) return sessionPromise;
    const configPath = configuredPath();
    const pending = (async () => {
      const config = await loadKnoloMcpConfigFile(configPath);
      const pluginConfig = toPluginConfig(config);
      const service = await KnoloOpenClawService.create(pluginConfig);
      const caller = {
        agentId: config.agentId,
        ...(config.sessionId === undefined ? {} : { sessionId: config.sessionId }),
      };
      return { config, service, caller };
    })();
    sessionPromise = pending;
    pending.catch(() => {
      // Do not cache a failed lazy initialization. A later call may retry after
      // the user fixes the file path or its contents.
      if (sessionPromise === pending) sessionPromise = undefined;
    });
    return pending;
  }

  return {
    async status() {
      const { service, caller } = await getSession();
      return { mounts: await service.statusWithFreshness(caller) };
    },

    async search(args) {
      const { service, caller } = await getSession();
      const request = { query: args.query };
      if (args.imageIds !== undefined) request.imageIds = args.imageIds;
      if (args.limit !== undefined) request.limit = args.limit;
      return service.search(request, caller);
    },

    async get(args) {
      const { service, caller } = await getSession();
      const request = {
        imageId: args.imageId,
        objectId: args.objectId,
        stateRoot: args.stateRoot,
      };
      if (args.start !== undefined) request.start = args.start;
      if (args.end !== undefined) request.end = args.end;
      return service.get(request, caller);
    },

    async verify(imageId) {
      const { service, caller } = await getSession();
      return { results: await service.verify(imageId, caller) };
    },

    async receiptCite(args) {
      const bundlePath = requireAbsolutePath(args.bundlePath, 'bundlePath');
      const imagePath = requireAbsolutePath(args.imagePath, 'imagePath');
      const [rawBundle, imageBytes] = await Promise.all([
        readLocalFile(bundlePath, 'receipt bundle', MAX_BUNDLE_BYTES),
        readLocalFile(imagePath, 'Knowledge Image', MAX_IMAGE_BYTES),
      ]);
      let text;
      try {
        text = FATAL_UTF8_DECODER.decode(rawBundle);
      } catch {
        throw new KnoloAdapterError('Receipt bundle is not valid UTF-8 JSON.', 'KNOLO_RECEIPT_INVALID');
      }
      let bundle;
      try {
        bundle = JSON.parse(text);
      } catch {
        throw new KnoloAdapterError('Receipt bundle is not valid JSON.', 'KNOLO_RECEIPT_INVALID');
      }
      if (bundle === null || typeof bundle !== 'object' || Array.isArray(bundle)) {
        throw new KnoloAdapterError('Receipt bundle must decode to a JSON object.', 'KNOLO_RECEIPT_INVALID');
      }
      try {
        // Raw bytes, not a re-serialized object, are passed so the answer binds
        // to the exact bundle file that was inspected.
        return citeReceiptBundle(bundle, imageBytes, rawBundle);
      } catch (error) {
        throw new KnoloAdapterError(
          `Receipt bundle verification failed: ${error instanceof Error ? error.message : String(error)}`,
          'KNOLO_RECEIPT_INVALID',
        );
      }
    },
  };
}
