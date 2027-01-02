import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

const docs = [{ id: 'smoke', text: 'smoke test content' }];
const bytes = await buildPack(docs);
const pack = await mountPack({ src: bytes });
const hits = query(pack, 'smoke');
if (!hits.length || !hits[0].text.includes('smoke test content')) {
  throw new Error('smoke query returned unexpected hits');
}
const { receipt } = queryWithReceipt(pack, 'smoke');
verifyReceipt(receipt, pack);
console.log('smoke ok');
