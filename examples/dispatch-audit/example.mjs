// SPDX-License-Identifier: Apache-2.0
import { readFile } from 'node:fs/promises';
import { audit } from './audit.mjs';

const image = await readFile(new URL('./proof/files.v5', import.meta.url));
const bundle = JSON.parse(await readFile(new URL('./proof/seabird.receipt.json', import.meta.url)));
const routes = JSON.parse(process.argv[2] ?? '[[1,5],[4,2,7],[3,6]]');
const result = audit(image, bundle, routes);
console.log(JSON.stringify(result, null, 2));
if (result.verdict !== 'optimal') process.exitCode = 1;
