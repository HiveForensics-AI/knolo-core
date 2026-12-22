import { stat } from 'node:fs/promises';
import {
  KnoloOpenClawService,
  KnoloPluginError,
  type KnoloPluginConfig,
} from '@knolo/tools';
import { knoloPluginConfig, type KnoloMcpConfig } from './config.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';

export type ImageRefresh = () => Promise<void>;

type MountedFileStamp = {
  path: string;
  size: bigint;
  mtimeNs: bigint;
};

type FileStamp = MountedFileStamp & {
  ctimeNs?: bigint;
  dev?: bigint;
  ino?: bigint;
};

type LoadedFiles = {
  config: FileStamp;
  images: readonly FileStamp[];
  policies: readonly FileStamp[];
  graphs: readonly FileStamp[];
};

export async function createImageRefresh(options: {
  configPath: string;
  agentId: string;
  loadConfig: () => Promise<KnoloMcpConfig>;
  service: KnoloOpenClawService;
  graphs: Map<string, PinnedKarGraph>;
  pluginConfig: KnoloPluginConfig;
  graphPaths: readonly string[];
}): Promise<ImageRefresh> {
  // Stamps move only after the new files match the pins in the config.
  // A rejected reload leaves the previous image loaded and unserved.
  let loaded: LoadedFiles = {
    config: await stampFile(options.configPath),
    images: await stampMountedImages(options.service.mountedFiles()),
    policies: await stampFiles(
      uniquePaths(options.pluginConfig.mounts.map((mount) => mount.policyPath))
    ),
    graphs: await stampFiles(uniquePaths(options.graphPaths)),
  };
  let tail: Promise<void> = Promise.resolve();

  const refreshOnce = async (): Promise<void> => {
    if (
      !(await filesDrifted([loaded.config])) &&
      !(await filesDrifted(loaded.images)) &&
      !(await filesDrifted(loaded.policies)) &&
      !(await filesDrifted(loaded.graphs))
    ) {
      return;
    }
    const configBefore = await tryStampFile(options.configPath);
    const config = await options.loadConfig();
    const next = knoloPluginConfig(config);
    const reloaded = {
      ...options.pluginConfig,
      mounts: next.mounts,
    };
    if (next.grokHome === undefined) {
      delete reloaded.grokHome;
    } else {
      reloaded.grokHome = next.grokHome;
    }
    const imageFiles = imagePaths(config);
    const policyFiles = policyPaths(config);
    const graphFiles = karPaths(config, options.agentId);
    const imagesBefore = await tryStampFileMap(imageFiles);
    const policiesBefore = await tryStampFiles(policyFiles);
    const graphsBefore = await tryStampFiles(graphFiles);
    let pinned: Map<string, PinnedKarGraph>;
    if (graphFiles.length > 0) {
      const candidate = await KnoloOpenClawService.create(reloaded);
      pinned = await pinConfiguredGraphs(config, candidate, options.agentId);
    } else {
      pinned = new Map();
    }
    await options.service.reload(reloaded);
    const images = await stampMountedImages(
      options.service.mountedFiles(),
      imagesBefore
    );
    const policies = policiesBefore ?? (await stampFiles(policyFiles));
    const graphs = graphsBefore ?? (await stampFiles(graphFiles));
    const configStamp = configBefore ?? (await stampFile(options.configPath));
    options.graphs.clear();
    for (const [id, graph] of pinned) options.graphs.set(id, graph);
    loaded = { config: configStamp, images, policies, graphs };
  };

  return () => {
    const run = tail.then(refreshOnce);
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

function uniquePaths(paths: readonly string[]): string[] {
  return [...new Set(paths)];
}

function imagePaths(config: KnoloMcpConfig): string[] {
  return uniquePaths(config.mounts.map((mount) => mount.path));
}

function policyPaths(config: KnoloMcpConfig): string[] {
  return uniquePaths(config.mounts.map((mount) => mount.policyPath));
}

function karPaths(config: KnoloMcpConfig, agentId: string): string[] {
  return uniquePaths(
    config.mounts.flatMap((mount) =>
      mount.kar && mount.agents.includes(agentId) ? [mount.kar.graphPath] : []
    )
  );
}

async function tryStampFile(filePath: string): Promise<FileStamp | null> {
  try {
    return await stampFile(filePath);
  } catch {
    return null;
  }
}

async function tryStampFiles(
  paths: readonly string[]
): Promise<FileStamp[] | null> {
  try {
    return await stampFiles(paths);
  } catch {
    return null;
  }
}

async function tryStampFileMap(
  paths: readonly string[]
): Promise<Map<string, FileStamp>> {
  const stamps = new Map<string, FileStamp>();
  for (const filePath of paths) {
    const stamp = await tryStampFile(filePath);
    if (stamp) stamps.set(filePath, stamp);
  }
  return stamps;
}

async function stampMountedImages(
  mounted: readonly MountedFileStamp[],
  before?: ReadonlyMap<string, FileStamp>
): Promise<FileStamp[]> {
  const stamps: FileStamp[] = [];
  for (const file of mounted) {
    const prior = before?.get(file.path);
    if (prior && prior.size === file.size && prior.mtimeNs === file.mtimeNs) {
      stamps.push(prior);
      continue;
    }
    try {
      const metadata = await stat(file.path, { bigint: true });
      if (
        metadata.isFile() &&
        metadata.size === file.size &&
        metadata.mtimeNs === file.mtimeNs
      ) {
        stamps.push({
          path: file.path,
          size: file.size,
          mtimeNs: file.mtimeNs,
          ctimeNs: metadata.ctimeNs,
          dev: metadata.dev,
          ino: metadata.ino,
        });
        continue;
      }
    } catch {
      // Fall back to the mount-time size and mtimeNs so the next refresh
      // treats the missing or drifted image as stale and reloads fail-closed.
    }
    stamps.push({
      path: file.path,
      size: file.size,
      mtimeNs: file.mtimeNs,
    });
  }
  return stamps;
}

async function filesDrifted(files: readonly FileStamp[]): Promise<boolean> {
  for (const file of files) {
    try {
      const metadata = await stat(file.path, { bigint: true });
      if (
        !metadata.isFile() ||
        metadata.size !== file.size ||
        metadata.mtimeNs !== file.mtimeNs ||
        (file.ctimeNs !== undefined && metadata.ctimeNs !== file.ctimeNs) ||
        (file.dev !== undefined && metadata.dev !== file.dev) ||
        (file.ino !== undefined && metadata.ino !== file.ino)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

async function stampFile(filePath: string): Promise<FileStamp> {
  const [stamp] = await stampFiles([filePath]);
  return stamp;
}

async function stampFiles(paths: readonly string[]): Promise<FileStamp[]> {
  const stamps: FileStamp[] = [];
  for (const filePath of paths) {
    try {
      const metadata = await stat(filePath, { bigint: true });
      if (!metadata.isFile()) {
        throw new Error('not a file');
      }
      stamps.push({
        path: filePath,
        size: metadata.size,
        mtimeNs: metadata.mtimeNs,
        ctimeNs: metadata.ctimeNs,
        dev: metadata.dev,
        ino: metadata.ino,
      });
    } catch (error) {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        `Could not stat ${filePath}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
  }
  return stamps;
}
