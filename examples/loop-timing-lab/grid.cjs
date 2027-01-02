/* Loop Timing Lab. A frame contains one sample for every channel. */
(function (root) {
  'use strict'
  function integer(v, min, max, label) {
    if (!(typeof v === 'string' || typeof v === 'number') ||
        !/^-?\d{1,12}$/.test(String(v)) || Number(v) < min || Number(v) > max)
      throw new RangeError(label)
    return Number(v)
  }
  function tempo(input) {
    if (!(typeof input==='number'||typeof input==='string') || !/^\d{1,3}(?:\.\d{1,3})?$/.test(String(input))) throw new RangeError('bpm')
    const [a, b=''] = String(input).split('.')
    const value = Number(a) * 1000 + Number(b.padEnd(3,'0'))
    if (value < 20000 || value > 320000) throw new RangeError('bpm')
    return BigInt(value)
  }
  function layer(v) {
    if (!v) throw new RangeError('layer')
    const hz = integer(v.hz,8000,384000,'hz')
    const frames = integer(v.frames,1,500000000,'frames')
    const offset = integer(v.offset ?? 0, -hz*2, hz*2,'offset')
    return {hz,frames,offset}
  }
  function ms(n,d) {return Number(n * 1000n) / Number(d)}
  function rounded(n,d) {return (2n*n + d) / (2n*d)}
  function analyse(input) {
    const bpm = tempo(input.bpm)
    const beats = integer(input.beats,1,32,'beats')
    const loops = integer(input.loops,1,65536,'loops')
    const a = layer(input.a), b=layer(input.b)
    const span = 60000n * BigInt(beats)
    const n = BigInt(loops), ahz=BigInt(a.hz), bhz=BigInt(b.hz)
    const numerator = span * ahz
    const target = k => rounded(numerator*k,bpm)
    const grid = k => ms(target(k)*bpm - numerator*k, bpm*ahz)
    function describe(x) {
      const hz=BigInt(x.hz), frames=BigInt(x.frames), off=BigInt(x.offset)
      const slope = frames * bpm - hz * span
      return {
        ...x, periodMs:ms(frames,hz), exact:slope===0n,
        nearestFrames:Number(rounded(span*hz,bpm)),
        idealFrames:Number(span*hz)/Number(bpm), initialMs:ms(off,hz),
        errorPerLoopMs:ms(slope,hz*bpm), errorMs:ms(slope*n+off*bpm,hz*bpm),
        fitBpm:60*x.hz*beats/x.frames
      }
    }
    const periodDiff = BigInt(b.frames)*ahz-BigInt(a.frames)*bhz
    const offsetDiff = BigInt(b.offset)*ahz-BigInt(a.offset)*bhz
    const denominator=ahz*bhz
    const relativeAt = k => ms(offsetDiff+periodDiff*k,denominator)
    const relative = periodDiff===0n ?
        (offsetDiff===0n?'together':'offset') :
        (offsetDiff===0n?'drift':'mixed')
    const first = Array.from({length:8},(_,i)=>{
      const k=BigInt(i)
      return {index:i+1, start:Number(target(k)), end:Number(target(k+1n)),
        frames:Number(target(k+1n)-target(k)), gridErrorMs:grid(k+1n)}
    })
    // At constant tempo find the shortest repeat count that fits both clocks.
    const gcd=(u,v)=>v===0n ? u : gcd(v,u%v)
    const repeat=bpm/gcd(bpm,gcd(ahz*span,bhz*span))
    const common={loops:Number(repeat),seconds:Number(span*repeat)/Number(bpm),
      framesA:Number(span*repeat*ahz/bpm),framesB:Number(span*repeat*bhz/bpm)}
    const A=describe(a), B=describe(b)
    // Matching means exact coincidence after a positive whole number of cycles.
    // A crossover between loop boundaries cannot be a matching boundary.
    const meet = relative==='mixed' && offsetDiff*periodDiff<0n && offsetDiff%periodDiff===0n
      ? Number(-offsetDiff/periodDiff) : null
    const selectedExamples = {
      together: !A.exact?'shared-tempo-drift':a.offset<0?'common-early-origin':
        a.offset===0&&a.hz!==b.hz?'equal-duration-rates':null,
      offset:'fixed-start-delay', drift:'one-frame-drift',
      mixed: meet===null ? null : 'endpoint-cancellation'
    }
    const checkpoints=[...new Set([0,1,Math.floor(loops/2),loops,loops+1])].sort((x,y)=>x-y).map(i=>{
      const k=BigInt(i)
      function error(t) {
        const hz=BigInt(t.hz)
        return ms((BigInt(t.frames)*bpm-hz*span)*k+BigInt(t.offset)*bpm,bpm*hz)
      }
      return {loop:i,aMs:error(a),bMs:error(b),gapMs:relativeAt(k)}
    })
    return {
      bpm:Number(bpm)/1000,beats,loops, a:A,b:B, common, checkpoints, example:selectedExamples[relative],
      phraseExample:repeat>1n?'shortest-exact-phrase':null, meetingLoop:meet,
      durationSeconds:Number(span*n)/Number(bpm), relation:relative,
      periodEqual:periodDiff===0n, anchorEqual:offsetDiff===0n,
      signedGapMs:relativeAt(n), startGapMs:relativeAt(0n), gapPerLoopMs:ms(periodDiff,denominator),
      exactEndCoincidence:offsetDiff+periodDiff*n===0n,
      endAFrame:Number(target(n)), gridErrorMs:grid(n),
      first, clockHz:a.hz, fixedGridPossible:numerator%bpm===0n,
      rule:relative==='together'?
        (A.exact && a.offset===0 ? 'aligned' : (A.exact?'origin':'shared')):relative
    }
  }
  function parsePCM(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength<44 ||
        buffer.byteLength>32*1024*1024) throw new RangeError('size')
    const data = new DataView(buffer)
    const u32 = p=>data.getUint32(p,true), u16=p=>data.getUint16(p,true)
    const tag = p=>String.fromCharCode(...new Uint8Array(buffer,p,4))
    if(tag(0)!=='RIFF' || tag(8)!=='WAVE' || u32(4)+8!==data.byteLength)
      throw new RangeError('wave')
    let fmt=null, bytes=0, p=12, chunks=0
    while(p+8<=data.byteLength) {
      if(++chunks>8192) throw new RangeError('chunk')
      const len=u32(p+4), id=tag(p)
      p+=8
      if(p+len>data.byteLength) throw new RangeError('chunk')
      if(id==='fmt ') {
        if (fmt || len<16 || u16(p)!==1 || u16(p+14)!==16) throw new RangeError('pcm')
        const channels=u16(p+2),hz=u32(p+4), width=u16(p+12)
        if (![1,2].includes(channels) || width!==channels*2 || u32(p+8)!==hz*width ||
            hz<8000 || hz>384000) throw new RangeError('format')
        fmt={hz,channels,width}
      } else if(id==='data') {
        if(!fmt || bytes || !len) throw new RangeError('data')
        bytes=len
      } else if(id==='smpl' || id==='cue ' || id==='plst') {
        throw new RangeError('markers')
      }
      p += len + len%2
    }
    if (p!==data.byteLength || !fmt || !bytes || bytes % fmt.width)
      throw new RangeError('frames')
    return {hz:fmt.hz, channels:fmt.channels, frames:bytes/fmt.width}
  }
  function make(bpm,beats,loops,hz,a,b,offset=0,hzB=hz,offsetA=0) {
    return {bpm,beats,loops,a:{hz,frames:a,offset:offsetA},b:{hz:hzB,frames:b,offset}}
  }
  const presets={
    drift:make(123,4,2048,48000,93659,93658),
    shared:make(123,4,2048,48000,93659,93659),
    offset:make(120,4,512,48000,96000,96000,1440),
    aligned:make(120,4,512,48000,96000,88200,0,44100),
    mixed:make(120,4,1200,48000,96000,95999,1200),
    origin:make(120,4,128,48000,96000,96000,-960,48000,-960),
    phrase:make(123,4,41,48000,93659,86049,0,44100)
  }
  const api={analyse,parsePCM,presets}
  if(typeof module!=='undefined' && module.exports) module.exports=api
  else root.LoopGrid=api
})(globalThis)
