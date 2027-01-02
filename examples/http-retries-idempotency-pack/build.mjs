// node examples/http-retries-idempotency-pack/build.mjs
import { build, verification } from './pack-lib.mjs';

const result = await build(verification);
console.log(JSON.stringify({ ok: true, ...result }, null, 2));
