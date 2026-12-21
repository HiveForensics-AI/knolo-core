'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {analyse,presets} = require('../grid.cjs')
const {select,ref,slugs} = require('../diagnose.cjs')
const cases = require('../examples/cases.json')
const pin = require('../pin.json')
const rows = require('../evidence/lookups.json')
const policy = require('../policy.json')
const read = file => fs.readFileSync(path.join(__dirname,'..',file))
const json = file => JSON.parse(read(file))
const image = read('skills.v5')
const imageReport = json('evidence/image.verify.json')
const digest = data => createHash('sha256').update(data).digest('hex')
assert.equal(digest(image),pin.byteSha256)
assert.equal(imageReport.verified,true)
assert.equal(imageReport.stateRoot,pin.stateRoot)
assert.equal(policy.default,'deny')
assert.deepEqual(policy.rules.map(r=>[r.principal,r.action,r.kind,r.effect]),
  [['box:reader','query','chunk','allow'],['box:reader','read','chunk','allow']])
assert.equal(rows.length,7)
assert.equal(new Set(rows.map(r=>r.receiptId)).size,7)
assert.deepEqual(new Set(rows.map(r=>r.card)),slugs)
let sections=0
for(const row of rows) {
  const {card,query}=row
  const f=ref(card)
  assert.equal(f.query,query)
  assert.deepEqual(row.cards,[card])
  const source=read(f.source).toString('utf8')
  const chunks=source.split(/\n(?=#+ )/).map(k=>k.trim())
  assert.equal(chunks.length,row.sections)
  for(const chunk of chunks) assert.ok(image.includes(chunk),'missing body in image for '+card)
  assert.ok(image.includes('source: '+f.source+'\n'))
  const b=json(f.savedLookup.path)
  const v=json('receipts/'+card+'.verify.json')
  const c=json('receipts/'+card+'.cite.json')
  const r=b.receipt
  assert.deepEqual(b.pack,pin)
  assert.deepEqual(b.policy,policy)
  assert.equal(r.byteSha256,pin.byteSha256)
  assert.equal(r.stateRoot,pin.stateRoot)
  assert.deepEqual(r.caller,{agentId:'receiver',sessionId:'local-check'})
  assert.equal(r.query,query)
  assert.equal(r.match,'all')
  assert.equal(r.hitCount,row.sections)
  assert.equal(r.receiptId,row.receiptId)
  assert.equal(r.authorization.decision,'allow')
  assert.equal(r.authorization.principal,'box:reader')
  assert.deepEqual(r.authorization.allowedHits,r.queryResult.hits)
  assert.deepEqual(r.returned.map(h=>h.objectId),r.queryResult.hits.map(h=>h.objectId))
  assert.equal(r.queryResult.plan.limit,f.limit)
  assert.deepEqual(r.queryResult.plan.textQuery.terms,[{text:f.source.toLowerCase(),phrase:true}])
  assert.equal(v.decision,'allow')
  assert.equal(v.integrity,'record-and-replay')
  assert.equal(v.receiptId,row.receiptId)
  assert.equal(v.ok,true)
  assert.deepEqual(c.pack,pin)
  assert.equal(c.bundleSha256,f.savedLookup.bundleSha256)
  sections+=row.sections
}
assert.equal(sections,51)
console.log('PASS 7 saved receipts, 7 verify/cite pairs, 51 section bodies and the byte pin')
console.log('This fixture check does not run the Knolo CLI. See verify.mjs for a live run.')
for(const [name,c] of Object.entries(cases)){
  assert.deepEqual(c.input,presets[name])
  const r=select(c.input,c.topic)
  assert.equal(r.card.slug,c.card)
  assert.equal(r.status,'example')
}
const {timing:t,calculations:pts}=select(presets.mixed)
assert.equal(t.startGapMs,25)
assert.equal(t.firstMeeting,1200)
assert.equal(pts.find(r=>r.loop===600).gapMs,12.5)
assert.equal(t.finalGapMs,0)
assert.equal(pts.at(-1).gapMs,-1/48)
assert.equal(select(presets.drift).timing.finalGapMs,-128/3)
assert.equal(select(presets.offset).timing.finalGapMs,30)
assert.equal(select(presets.shared).timing.finalGapMs,0)
assert.equal(select(presets.origin).timing.aVsGridMs,-20)
assert.equal(select(presets.aligned).timing.aVsGridMs,0)
assert.deepEqual(select(presets.phrase,'phrase').timing.commonPhrase,
  {loops:41,seconds:80,framesA:3840000,framesB:3528000})
for(const [bpm,beats,loops] of [[120,4,1],[128,4,2],[140,4,7],[224,3,14]]){
  const q=select({...presets.phrase,bpm,beats},'phrase')
  assert.equal(q.timing.commonPhrase.loops,loops)
  assert.equal(q.card===null,loops===1)
}
const same={hz:48000,frames:96000,offset:0}
const pair=(a,b)=>({bpm:120,beats:4,loops:1200,a:{...same,...a},b:{...same,...b}})
const none=[
  pair({},{}),pair({offset:1},{offset:1}),
  pair({},{offset:1,frames:95998}),pair({},{offset:-1,frames:95999})]
for(const q of none) assert.equal(select(q).card,null)
for(const topic of ['audio quality','bluetooth','noise','licensing','unknown','']) {
  assert.equal(select({},topic).status,'outside-scope')
  assert.equal(select({},topic).card,null)
}
for(const bad of [0,19.999,321,'1e2',[],null,'120.1234']) {
  assert.throws(()=>select({...presets.drift,bpm:bad}),RangeError)
}
assert.throws(()=>ref('../private'))
assert.throws(()=>select(pair({hz:0},{})),RangeError)
assert.throws(()=>select(pair({frames:-1},{})),RangeError)
console.log('PASS 7 example routes, 4 phrase cases, 4 unmatched boundaries, 6 out-of-scope requests and 10 invalid inputs')
let mixed=0, shouldMeet=0
for(let offset=-18;offset<=18;offset++)for(let diff=-13;diff<=13;diff++){
  if(!offset||!diff)continue
  const r=analyse(pair({},{offset,frames:96000+diff}))
  // Independent finite oracle, every possible positive exact boundary is <= 18.
  let first=null
  for(let k=1;k<=18;k++) if(96000*k===(96000+diff)*k+offset){first=k;break}
  assert.equal(r.meetingLoop,first)
  assert.equal(r.example,first===null?null:'endpoint-cancellation')
  mixed++
  if(first)shouldMeet++
}
console.log('PASS '+mixed+' mixed inputs, '+shouldMeet+' exact positive crossings')
