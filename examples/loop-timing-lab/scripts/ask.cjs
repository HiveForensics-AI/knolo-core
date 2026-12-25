'use strict'
// Send only the seven path lookups and one control case through local stdio.
const assert = require('node:assert/strict')
const {createInterface} = require('node:readline')
const {spawn} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const {select}=require('../diagnose.cjs')
const cases=require('../examples/cases.json')
const pin=require('../pin.json')
function inspectCard(slug,entries,source) {
  const lines=source.split('\n'), coverage=new Set(), ids=new Set()
  const total=lines.filter(l=>l.startsWith('#')).length
  assert.equal(entries.length,total,'incomplete card '+slug)
  for (const {objectId,content} of entries) {
    assert.ok(typeof objectId==='string'&&!ids.has(objectId),'repeated object')
    ids.add(objectId)
    const m=/^source: (.+)\nlocator: lines (\d+)-(\d+)\n\n([\s\S]*)$/.exec(content)
    assert.ok(m,'missing source and line locator')
    assert.equal(m[1],'skills/'+slug+'/SKILL.md')
    const a=Number(m[2]),b=Number(m[3])
    assert.ok(a>=1&&a<=b&&b<=lines.length)
    assert.equal(m[4],lines.slice(a-1,b).join('\n').trim(),'text differs at '+m[1]+' line '+a)
    for (let i=a-1;i<b;i++) coverage.add(i)
  }
  lines.forEach((line,i)=>{ if(line.trim()) assert.ok(coverage.has(i),'missing line '+(i+1)) })
  return total
}
async function check(tool) {
  const verified=await tool('knolo_verify',{})
  assert.equal(verified.results.length,1)
  assert.equal(verified.results[0].valid,true)
  const fresh=[]
  for(const c of Object.values(cases)) {
    const {card}=select(c.input,c.topic)
    const {slug,query,limit}=card
    assert.equal(slug,c.card)
    const answer=await tool('knolo_search',{query,limit})
    const receipt=answer.receipts[0]
    assert.equal(receipt.match,'all')
    assert.match(receipt.receiptId,/^qr_[a-f0-9]{24}$/)
    assert.equal(answer.receipts.length,1)
    const entries=[]
    for(const {imageId,objectId,stateRoot} of answer.hits) {
      assert.equal(imageId,'loop-timing')
      assert.equal(stateRoot,pin.stateRoot)
      const entry=await tool('knolo_get',{imageId,objectId,stateRoot})
      entries.push({objectId,content:entry.content})
    }
    const src=fs.readFileSync(path.join(__dirname,'..',card.source),'utf8')
    const n=inspectCard(slug,entries,src)
    fresh.push({slug,query,sections:n,id:receipt.receiptId})
  }
  assert.equal(new Set(fresh.map(r=>r.id)).size,7)
  const miss=await tool('knolo_search',{query:'"skills/volume-matching/SKILL.md"',limit:20})
  assert.equal(miss.hits.length,0,'missing card should stay missing')
  return fresh
}
// serverVersion is the @knolo/mcp version the caller expects to be running.
async function ask(command,args,options,serverVersion) {
  const child=spawn(command,args,{...options,stdio:['pipe','pipe','inherit']})
  const input=createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]()
  let id=0
  const send=obj=>child.stdin.write(JSON.stringify(obj)+'\n')
  const exit=new Promise((resolve,reject)=>{
    child.on('error',reject)
    child.on('close',resolve)
  })
  const timer=setTimeout(()=>child.kill(),60_000)
  async function call(method,params) {
    send({jsonrpc:'2.0',id:++id,method,params})
    for(;;) {
      const {value,done}=await input.next()
      assert.ok(!done,'unexpected end of MCP stream')
      const m=JSON.parse(value)
      if (m.id!==id) continue
      assert.ok(!m.error,'MCP request failed for '+method)
      return m.result
    }
  }
  async function tool(name,args) {
    const r=await call('tools/call',{name,arguments:args})
    assert.ok(!r.isError,name+' failed')
    return r.structuredContent||JSON.parse(r.content[0].text)
  }
  try {
    const hello=await call('initialize',{protocolVersion:'2025-11-25',
      capabilities:{},clientInfo:{name:'local-check',version:'0'}})
    assert.equal(hello.serverInfo.version,serverVersion)
    send({jsonrpc:'2.0',method:'notifications/initialized'})
    const matches=await check(tool)
    child.stdin.end()
    assert.equal(await exit,0,'server failed on close')
    return matches
  } finally {
    clearTimeout(timer)
    if(child.exitCode===null) child.kill()
  }
}
module.exports={inspectCard,check,ask}
