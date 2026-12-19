import { createHash } from 'node:crypto';
import { isBuiltin } from 'node:module';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { v0_3 } from '@anthropic-ai/mcpb/schemas';
import { build } from 'esbuild';
import { zipSync } from 'fflate';

const repository = fileURLToPath(new URL('../../..', import.meta.url));
const packageRoot = path.join(repository, 'packages/mcp');
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const encodeJson = (value) =>
  Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

export function createManifest(pkg, registry) {
  if (
    pkg.name !== '@knolo/mcp' ||
    pkg.version !== registry.version ||
    registry.packages?.find((item) => item.identifier === pkg.name)?.version !==
      pkg.version
  ) {
    throw new Error(
      'MCP package and server.json versions must match before bundling.'
    );
  }
  return v0_3.McpbManifestSchema.parse({
    manifest_version: '0.3',
    name: 'knolo-mcp',
    display_name: 'Knolo',
    version: pkg.version,
    description: pkg.description,
    author: {
      name: 'Hive Forensics AI',
      url: 'https://github.com/HiveForensics-AI',
    },
    license: pkg.license,
    repository: {
      type: 'git',
      url: 'https://github.com/HiveForensics-AI/knolo-core',
    },
    documentation:
      'https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/integrations/mcpb.md',
    tools_generated: true,
    server: {
      type: 'node',
      entry_point: 'server/knolo-mcp.mjs',
      mcp_config: {
        command: 'node',
        args: ['${__dirname}/server/knolo-mcp.mjs'],
        env: { KNOLO_MCP_CONFIG: '${user_config.config_path}' },
      },
    },
    compatibility: {
      platforms: ['darwin', 'linux', 'win32'],
      runtimes: { node: pkg.engines.node },
    },
    user_config: {
      config_path: {
        type: 'file',
        title: 'Knolo configuration',
        description:
          'Absolute path to your knolo-mcp.json with local image pins and policy paths.',
        required: true,
      },
    },
  });
}

async function bundledDependencies(inputs) {
  const cache = new Map();
  async function owner(directory) {
    if (cache.has(directory)) return cache.get(directory);
    const pending = (async () => {
      try {
        const pkg = await json(path.join(directory, 'package.json'));
        if (pkg.name && pkg.version) return { directory, pkg };
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      const parent = path.dirname(directory);
      if (parent === directory)
        throw new Error('Cannot identify a bundled dependency.');
      return owner(parent);
    })();
    cache.set(directory, pending);
    return pending;
  }
  const packages = new Map();
  for (const input of Object.keys(inputs).sort()) {
    const info = await owner(path.dirname(path.resolve(repository, input)));
    packages.set(`${info.pkg.name}@${info.pkg.version}`, info);
  }
  const dependencies = [];
  const notices = [];
  for (const [id, { directory, pkg }] of [...packages].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0
  )) {
    const names = (await readdir(directory))
      .filter((name) =>
        /^(?:licen[cs]e|copying|notice)(?:[._-].*)?$/i.test(name)
      )
      .sort();
    if (!names.length && pkg.name.startsWith('@knolo/')) {
      notices.push(
        `${id}\n\n${await readFile(path.join(repository, 'LICENSE'), 'utf8')}`
      );
    } else {
      if (!names.length)
        throw new Error(`Missing license text for bundled dependency ${id}.`);
      for (const name of names)
        notices.push(
          `${id} (${name})\n\n${await readFile(path.join(directory, name), 'utf8')}`
        );
    }
    dependencies.push({
      name: pkg.name,
      version: pkg.version,
      license: pkg.license ?? 'SEE LICENSE TEXT',
    });
  }
  return {
    dependencies,
    notices: Buffer.from(
      `${notices.join('\n\n-----\n\n').replace(/\r\n/g, '\n').trimEnd()}\n`
    ),
  };
}

export async function createMcpb() {
  const [pkg, registry] = await Promise.all([
    json(path.join(packageRoot, 'package.json')),
    json(path.join(packageRoot, 'server.json')),
  ]);
  const manifest = createManifest(pkg, registry);
  const result = await build({
    absWorkingDir: repository,
    entryPoints: {
      'server/knolo-mcp': 'packages/mcp/bin/knolo-mcp.mjs',
      'node_modules/@knolo/core/kite': 'packages/core/dist/kite/index.js',
      'node_modules/@knolo/box/sources': 'packages/box/dist/sources.js',
    },
    outdir: 'mcpb-runtime',
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    charset: 'utf8',
    legalComments: 'inline',
    metafile: true,
    write: false,
    logLevel: 'silent',
    // Some transitive CommonJS modules require Node builtins at runtime.
    banner: {
      js: "import { createRequire as __knoloCreateRequire } from 'node:module'; const require = __knoloCreateRequire(import.meta.url);",
    },
  });
  for (const output of Object.values(result.metafile.outputs)) {
    for (const imported of output.imports) {
      if (imported.external && !isBuiltin(imported.path)) {
        throw new Error(
          `Bundle has an external runtime dependency: ${imported.path}`
        );
      }
    }
  }
  const { dependencies, notices } = await bundledDependencies(
    result.metafile.inputs
  );
  const versionOf = (name) =>
    dependencies.find((pkg) => pkg.name === name).version;
  const files = {
    'manifest.json': encodeJson(manifest),
    ...Object.fromEntries(
      result.outputFiles.map((output) => [
        path
          .relative(path.join(repository, 'mcpb-runtime'), output.path)
          .split(path.sep)
          .join('/'),
        output.contents,
      ])
    ),
    // These Node package stubs preserve the service's lazy imports. Their
    // entries are already bundled and need no package installation at runtime.
    'node_modules/@knolo/core/package.json': encodeJson({
      name: '@knolo/core',
      version: versionOf('@knolo/core'),
      type: 'module',
      exports: { './kite': './kite.mjs' },
    }),
    'node_modules/@knolo/box/package.json': encodeJson({
      name: '@knolo/box',
      version: versionOf('@knolo/box'),
      type: 'module',
      exports: { '.': './sources.mjs' },
    }),
    LICENSE: Buffer.from(
      (await readFile(path.join(repository, 'LICENSE'), 'utf8')).replace(
        /\r\n/g,
        '\n'
      )
    ),
    'THIRD_PARTY_NOTICES.txt': notices,
    'bundle-info.json': encodeJson({
      name: pkg.name,
      version: pkg.version,
      dependencies,
    }),
  };
  // ZIP timestamps use local calendar fields. A fixed local date gives identical
  // headers across timezones, source mtimes, checkout paths, and operating systems.
  const entries = Object.fromEntries(
    Object.keys(files)
      .sort()
      .map((name) => [
        name,
        [
          files[name],
          { mtime: new Date(1980, 0, 1), os: 3, attrs: 0o100644 << 16 },
        ],
      ])
  );
  const bytes = Buffer.from(zipSync(entries, { level: 9 }));
  return {
    bytes,
    manifest,
    filename: `knolo-mcp-${manifest.version}.mcpb`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

export async function writeMcpb(outDir) {
  const bundle = await createMcpb();
  await mkdir(outDir, { recursive: true });
  const staging = await mkdtemp(path.join(outDir, '.mcpb-'));
  try {
    const checksumName = `${bundle.filename}.sha256`;
    await writeFile(path.join(staging, bundle.filename), bundle.bytes);
    await writeFile(
      path.join(staging, checksumName),
      `${bundle.sha256}  ${bundle.filename}\n`
    );
    for (const name of [bundle.filename, checksumName])
      await rename(path.join(staging, name), path.join(outDir, name));
    return {
      archivePath: path.join(outDir, bundle.filename),
      sha256: bundle.sha256,
    };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  if (
    args.length &&
    (args.length !== 2 || args[0] !== '--out-dir' || !args[1].trim())
  ) {
    throw new Error('Usage: node build-mcpb.mjs [--out-dir <directory>]');
  }
  const outDir = args.length
    ? path.resolve(args[1])
    : path.join(repository, 'build/mcpb');
  const result = await writeMcpb(outDir);
  console.log(JSON.stringify(result));
}
