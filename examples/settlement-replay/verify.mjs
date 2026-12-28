import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {cases} from './ledger.mjs'
import {createHash} from 'node:crypto'
const pin=JSON.parse(fs.readFileSync('out/pin.json'))
const image='out/skills.v5'
assert.equal(createHash('sha256').update(fs.readFileSync(image)).digest('hex'),pin.sha256)
for(const [name] of cases){
  const base='out/'+name.toLowerCase()
  const record=fs.readFileSync(base+'.json','utf8')
  assert(record.includes(pin.stateRoot)&&record.includes(pin.sha256))
  for(const action of ['verify','cite']){
    const now=execFileSync('knolo',['receipt',action,base+'.json','--pack',image],{encoding:'utf8'})
    assert.equal(now,fs.readFileSync(base+'.'+action+'.txt','utf8'))
  }
}
console.log(cases.length,'portable receipts verified and cited')
