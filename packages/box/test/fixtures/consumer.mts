import {
  defaultBoxConfig,
  initBox,
  loadBoxConfig,
  type BoxConfig,
} from '@knolo/box';

const env = { GROK_HOME: './public', KNOLO_BOX_SESSION_ID: undefined };
const config: BoxConfig = defaultBoxConfig(env);
await loadBoxConfig(config.configPath, env);
await initBox({ configPath: 'box.json', roots: [], home: '.', env });

// @ts-expect-error Environment values must be strings or undefined.
defaultBoxConfig({ GROK_HOME: 123 });
