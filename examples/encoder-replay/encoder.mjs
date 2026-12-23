// A positive edge follows 00 -> 01 -> 11 -> 10. The first sample is the origin.
const ring = ['00','01','11','10'];
export function replay(samples, minEdgeUs) {
  if (!Number.isSafeInteger(minEdgeUs) || minEdgeUs < 1 || !Array.isArray(samples) || !samples.length)
    throw Error('Provide samples and a positive integral minimum edge spacing');
  // For each cumulative count, an earlier last edge dominates a later one.
  const gap=BigInt(minEdgeUs);
  let frontier=new Map([[0,null]]), work=0;
  const steps=[];
  for (const [i,row] of samples.entries()) {
    const phase=ring.indexOf(row.ab);
    if (phase<0 || !Number.isSafeInteger(row.us) || row.us<0) throw Error('Invalid row '+(i+1));
    if (!i) continue;
    const prev=samples[i-1], dt=row.us-prev.us;
    if (dt<=0) throw Error('Non-increasing timestamp at row '+(i+1));
    // Half-open interval (previous, current]. No interpolation of edge times.
    const cap=Number((BigInt(dt)-1n)/gap+1n);
    if (cap>1024) throw Error('Gap exceeds replay limit at row '+(i+1));
    const local=[];
    for(let n=-cap;n<=cap;n++)
      if ((ring.indexOf(prev.ab)+n-phase)%4===0) local.push(n);
    work+=frontier.size*local.length;
    if(work>2_000_000) throw Error('Trace exceeds replay limit at row '+(i+1));
    const next=new Map(), moves=new Set();
    const start=BigInt(prev.us)+1n, end=BigInt(row.us);
    for(const [count,last] of frontier) {
      const first=last===null || last+gap<start ? start : last+gap;
      for(const n of local) {
        // Extra opposite edge pairs only consume time. The shortest walk suffices.
        const finish=n===0 ? last : first+BigInt(Math.abs(n)-1)*gap;
        if(finish!==null && finish>end) continue;
        moves.add(n);
        const old=next.get(count+n);
        if(old===undefined || finish===null || (old!==null && finish<old))
          next.set(count+n,finish);
      }
    }
    const possible=[...moves].sort((a,b)=>a-b);
    const rule=!local.length?'edgeconflict':!next.size?'edgehistory':
      possible.length>1?'edgealias':'edgeunique';
    steps.push({rows:[i,i+1],cap,local,possible,rule});
    if (!next.size) return {steps,net:null};
    frontier=next;
  }
  const counts=[...frontier.keys()].sort((a,b)=>a-b);
  return {steps,net:{low:counts[0],high:counts.at(-1),stride:4}};
}
