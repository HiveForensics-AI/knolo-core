import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {replay} from './encoder.mjs';

const pack = 'reference/skills.v5';
const pin = '3424d9d6b3d79067107b02c31ae6d7c4601e9edfd8b7fd5650682b81dadf4804';
const rows = JSON.parse(readFileSync('reference/results.json','utf8'));
const rules = ['edgeunique','edgeconflict','edgealias','edgehistory'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const checkImage = bytes => assert.equal(digest(bytes),pin,'image pin changed');
const checkTrace = row => assert.deepEqual(replay(row.trace,100).steps.at(-1),row.step,'trace mismatch');
function checkReceipt(row,bytes) {
  const receipt = JSON.parse(bytes).receipt;
  assert.equal(receipt.query,row.step.rule,'wrong rule');
  assert.equal('sha256-'+digest(bytes),row.citation.bundleSha256,'bundle mismatch');
}
test('all four distinct cases are present',()=>{
  assert.deepEqual(rows.map(row=>row.step.rule),rules);
  assert.equal(new Set(rows.map(row=>row.verified.receiptId)).size,4);
});
for (const [i,rule] of rules.entries()) {
  test(rule+' verifies against the reference image',()=>{
    const row=rows[i], path='reference/'+rule+'.json';
    checkImage(readFileSync(pack));
    checkTrace(row);
    checkReceipt(row,readFileSync(path));
    function run(command) {
      return JSON.parse(execFileSync(process.execPath,[
        'node_modules/@knolo/cli/bin/knolo.mjs','receipt',command,path,'--pack',pack
      ],{timeout:15000,encoding:'utf8'}));
    }
    const verified=run('verify');
    assert.equal(verified.ok,true);
    assert.equal(verified.decision,'allow');
    assert.equal(verified.byteSha256,pin);
    assert.deepEqual(verified,row.verified);
    assert.deepEqual(run('cite'),row.citation);
  });
}
test('reject 101 us replaced by 100 us',()=>{
  const changed=structuredClone(rows[2]);
  changed.trace[1].us=100;
  assert.throws(()=>checkTrace(changed),/trace mismatch/);
});
test('reject a different valid receipt',()=>{
  assert.throws(()=>checkReceipt(rows[0],readFileSync('reference/edgealias.json')),/wrong rule/);
});
test('reject a changed image',()=>{
  const bytes=readFileSync(pack);
  bytes[0]^=1;
  assert.throws(()=>checkImage(bytes),/image pin changed/);
});
