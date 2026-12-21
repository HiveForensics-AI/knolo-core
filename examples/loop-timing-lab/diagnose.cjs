'use strict'
/* A local, structured-input host for the seven timing cards. No network. */
const {readFileSync} = require('node:fs')
const {join} = require('node:path')
const {presets, analyse} = require('./grid.cjs')
const pin = require('./pin.json')
const saved = require('./evidence/lookups.json')
const slugs = new Set([
  'common-early-origin', 'endpoint-cancellation', 'equal-duration-rates',
  'fixed-start-delay', 'one-frame-drift', 'shared-tempo-drift', 'shortest-exact-phrase'
])
function ref(slug) {
  if (!slug) return null
  if (!slugs.has(slug)) throw new Error('unknown timing card')
  const query = '"skills/'+slug+'/SKILL.md"'
  const row = saved.find(r => r.card === slug && r.query === query)
  if (!row) throw new Error('missing lookup')
  const verify = require('./receipts/'+slug+'.verify.json')
  const cite = require('./receipts/'+slug+'.cite.json')
  if (!verify.ok || verify.receiptId !== row.receiptId || verify.byteSha256 !== pin.byteSha256 ||
      verify.stateRoot !== pin.stateRoot || cite.pack.byteSha256 !== pin.byteSha256 ||
      cite.pack.stateRoot !== pin.stateRoot) throw new Error('saved reference does not match pin')
  return {
    slug, query, limit:20,
    source:'skills/'+slug+'/SKILL.md',
    savedLookup:{receiptId:row.receiptId,bundleSha256:cite.bundleSha256,
      path:'receipts/'+slug+'.receipt.json'}
  }
}
function select(input, topic='boundary') {
  if (!['boundary','phrase'].includes(topic))
    return {status:'outside-scope',card:null,detail:'Use a question about loop timing or phrase length.'}
  const r=analyse(input)
  // The phrase card concerns a grid length. It does not explain any initial offset.
  const slug=topic==='phrase'?r.phraseExample:r.example
  const detail=topic==='phrase' ?
      (slug?'Whole frame counts require a longer phrase.':'One cycle already fits both sample grids.') :
      r.relation==='offset'?'The gap is fixed.' :
      r.relation==='drift'?'The gap grows from a common start.' :
      r.relation==='mixed'?(r.meetingLoop===null?'No coincidence on any positive whole boundary.':
        'The two layers coincide only at boundary '+r.meetingLoop+'.') :
      !r.a.exact?'The two layers agree, but their period differs from the beat grid.' :
      r.a.offset<0?'Both layers start early and stay aligned.':
      r.a.offset>0?'Both layers start late and stay aligned.':'Both layers meet the beat grid.'
  return {
    status:slug?'example':'numbers-only',topic,detail,card:ref(slug),
    loops:r.loops,beats:r.beats,bpm:r.bpm,
    timing:{startGapMs:r.startGapMs,changePerLoopMs:r.gapPerLoopMs,finalGapMs:r.signedGapMs,
      aVsGridMs:r.a.errorMs,bVsGridMs:r.b.errorMs,firstMeeting:r.meetingLoop,
      endMatches:r.exactEndCoincidence,commonPhrase:r.common},
    calculations:r.checkpoints
  }
}
function args(argv) {
  if (!argv.length || argv.includes('--help')) {
    console.log('node diagnose.cjs <drift|shared|offset|aligned|mixed|origin|phrase|-> [--phrase] [--read]')
    console.log('Use - to read one JSON object on stdin. See examples/custom.json.')
    return
  }
  const [key,...flags]=argv
  if (!flags.every(f=>['--read','--phrase'].includes(f))) throw Error('unknown argument')
  let input
  if (key==='-') {
    const raw=readFileSync(0,'utf8')
    if (raw.length>16384) throw RangeError('one short timing object required')
    input=JSON.parse(raw)
  } else if (Object.hasOwn(presets,key)) input=presets[key]
  else throw Error('unknown preset')
  const r=select(input,key==='phrase'||flags.includes('--phrase')?'phrase':'boundary')
  console.log(JSON.stringify(r,null,2))
  if (flags.includes('--read') && r.card) {
    console.log('\n'+readFileSync(join(__dirname,r.card.source),'utf8'))
  }
}
if (require.main===module) {
  try {args(process.argv.slice(2))}
  catch(e) { console.error('Input or fixture error. '+(e instanceof SyntaxError?'Expected JSON.':e.message)); process.exitCode=2 }
}
module.exports={select,ref,slugs}
