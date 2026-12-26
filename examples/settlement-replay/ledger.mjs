import assert from 'node:assert/strict'
import fs from 'node:fs'
export function reconcile(events) {
  const seen = new Map()
  let cash = 0, due = 0
  for (const [type,id,n] of events) {
    assert(typeof id === 'string' && id.length && Number.isSafeInteger(n) && n > 0)
    if (seen.has(id)) {
      assert.deepEqual(seen.get(id), [type,n], 'conflicting event')
      continue
    }
    seen.set(id,[type,n])
    switch (type) {
      case 'review': case 'pending': break
      case 'award': due += n; break
      case 'deposit': cash += n; due -= n; break
      case 'cancel': due -= n; break
      case 'refund': cash -= n; due += n; break
      default: throw Error('unknown event')
    }
    assert(Number.isSafeInteger(cash) && Number.isSafeInteger(due) && cash >= 0)
  }
  assert(due >= 0,'unallocated credit')
  return [cash,due]
}
export const cases = JSON.parse(fs.readFileSync('cases.json'))
for (const [name,guide,events,want] of cases) {
  assert.deepEqual(reconcile(events),want,name)
  for (const e of events) assert.deepEqual(reconcile([...events,e]),want)
}
assert.throws(()=>reconcile([['deposit','d',40],['deposit','d',50]]),/conflicting/)
assert.throws(()=>reconcile([['promise','a',400]]),/unknown/)
assert.throws(()=>reconcile([['deposit','d',40]]),/unallocated/)
assert.throws(()=>reconcile([['award','a',.1]]))
assert.throws(()=>reconcile([['refund','r',4]]))
if (process.argv[2] === 'write') {
  for (const [name,guide,events,[cash,due]] of cases) {
    const dir = 'skills/'+name.toLowerCase()
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(dir+'/SKILL.md',[
      '# '+name,guide,'Synthetic single award. All values in USD cents.',
      'Event order, identifier and amount',...events.map(e=>'- '+e.join(' ')),
      'Net settled cents '+cash+'. Outstanding cents '+due+'.',''
    ].join('\n'))
  }
}
