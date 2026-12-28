import {replay} from './encoder.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const home=join(process.cwd(),'sandbox');
const box=join(home,'.knolo','box');
const config=join(box,'knolo-mcp-shared.json');
const pack=join(box,'skills.v5');
const proof=join(home,'proof');
mkdirSync(proof);
const options={env:{HOME:home,PATH:process.env.PATH},timeout:15000};
function cli(...args){
  return JSON.parse(execFileSync(process.execPath,['node_modules/@knolo/cli/bin/knolo.mjs','receipt',...args],options));
}
const proc=spawn(process.execPath,['node_modules/@knolo/mcp/bin/knolo-mcp.mjs','--config',config],
  {...options,stdio:['pipe','pipe','inherit']});
const replies=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
let id=0;
async function call(method,params){
  proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n');
  const reply=JSON.parse((await replies.next()).value);
  assert.equal(reply.id,id);
  assert.ok(reply.result && !reply.result.isError);
  return reply.result;
}
try {
  await call('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'encoder-replay',version:'1'}});
  proc.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const report=[];
  for(const trace of [
    [{us:0,ab:'00'},{us:100,ab:'01'}],
    [{us:0,ab:'00'},{us:100,ab:'11'}],
    [{us:0,ab:'00'},{us:101,ab:'11'}],
    [{us:0,ab:'00'},{us:1,ab:'01'},{us:2,ab:'11'}]
  ]){
    const step=replay(trace,100).steps.at(-1);
    const answer=await call('tools/call',{name:'knolo_search',arguments:{query:step.rule}});
    const text=answer.content.map(x=>x.text).join('');
    assert.ok(text.includes(step.rule));
    const receipt=text.match(/qr_[a-f0-9]{24}/)?.[0];
    assert.ok(receipt);
    const out=join(proof,step.rule+'.json');
    assert.ok(cli('export',receipt,'--config',config,'--out',out).ok);
    const saved=JSON.parse(readFileSync(out,'utf8')).receipt;
    assert.equal(saved.query,step.rule);
    assert.equal(saved.match,'all');
    assert.equal(saved.hitCount,1);
    assert.equal(saved.returned.length,1);
    const verified=cli('verify',out,'--pack',pack),citation=cli('cite',out,'--pack',pack);
    assert.equal(verified.ok,true);
    assert.equal(verified.decision,'allow');
    assert.equal(verified.receiptId,receipt);
    assert.equal(verified.byteSha256,citation.pack.byteSha256);
    assert.equal(verified.stateRoot,citation.pack.stateRoot);
    report.push({trace,step,verified,citation});
    console.log(step.rule,receipt,verified.integrity);
  }
  assert.equal(new Set(report.map(x=>x.step.rule)).size,4);
  writeFileSync(join(proof,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});
} finally {proc.stdin.end()}
