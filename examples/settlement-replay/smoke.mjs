import {spawn,execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {createInterface} from 'node:readline'
import {cases} from './ledger.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
const work = fs.mkdtempSync(path.join(process.env.HOME,'run-'))
const image=path.resolve('out/skills.v5'), policyPath=path.resolve('out/policy.json')
const config=work+'/mcp.json', auditDir=work+'/receipts'
fs.mkdirSync(auditDir)
const pin=JSON.parse(fs.readFileSync('out/pin.json'))
fs.writeFileSync(config,JSON.stringify({agentId:'mcp',auditDir,mounts:[{id:'settlement',path:image,policyPath,agents:['mcp'],principal:'box:reader',...pin}]}))
const child=spawn('knolo-mcp',['--config',config],{stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
let seq=0
async function rpc(method,params,notify=false){
  const id=notify?undefined:++seq
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
  if(notify)return
  for(;;){
    const {done,value}=await lines.next()
    if(done)throw Error('server exited')
    const msg=JSON.parse(value)
    if(msg.id===id){if(msg.error)throw Error(JSON.stringify(msg.error));return msg.result}
  }
}
const timer=setTimeout(()=>child.kill(),25000)
try {
  await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'replay',version:'1.0.0'}})
  await rpc('notifications/initialized',{},true)
  const tools=(await rpc('tools/list',{})).tools
  assert(tools.some(t=>t.name==='knolo_search'))
  const command=(...args)=>execFileSync('knolo',args,{encoding:'utf8',timeout:8000})
  const prompts=['buyer accepts','explicit award','same deposit','equal amounts','partial refund','returned transfer','repeated partial']
  for (const [i,[name,guide,events,[cash,due]]] of cases.entries()){
    const before=new Set(fs.readdirSync(auditDir))
    const result=await rpc('tools/call',{name:'knolo_search',arguments:{imageIds:['settlement'],query:'"'+prompts[i]+'"'}})
    assert(!result.isError,result.content[0].text)
    const {hits}=JSON.parse(result.content[0].text)
    assert.equal(hits.length,1,JSON.stringify([name,hits.map(h=>h.excerpt.slice(0,75))]))
    assert(hits[0].excerpt.includes('# '+name))
    assert(hits[0].excerpt.includes('Net settled cents '+cash+'. Outstanding cents '+due+'.'))
    const files=fs.readdirSync(auditDir).filter(k=>!before.has(k)&&k.endsWith('.json'))
    assert.equal(files.length,1)
    const id=files[0].slice(0,-5)
    const dest='out/'+name.toLowerCase()
    command('receipt','export',id,'--config',config,'--out',dest+'.json','--redact')
    const check=command('receipt','verify',dest+'.json','--pack',image)
    const cite=command('receipt','cite',dest+'.json','--pack',image)
    assert(check.trim()&&cite.trim())
    fs.writeFileSync(dest+'.verify.txt',check)
    fs.writeFileSync(dest+'.cite.txt',cite)
    console.log(name,prompts[i],cash,due,'verified')
  }
  const result=await rpc('tools/call',{name:'knolo_search',arguments:{query:'unrelatedgiraffe'}})
  assert.equal(JSON.parse(result.content[0].text).hits.length,0)
} finally {clearTimeout(timer);child.stdin.end();child.kill()}
