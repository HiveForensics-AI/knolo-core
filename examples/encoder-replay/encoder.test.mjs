import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replay} from './encoder.mjs';
test('a quiet interval preserves the last real edge',()=>{
  const trace=[{us:0,ab:'00'},{us:1,ab:'01'},{us:50,ab:'01'},{us:100,ab:'00'}];
  const blocked=replay(trace,100);
  assert.equal(blocked.net,null);
  assert.equal(blocked.steps.at(-1).rule,'edgehistory');
  trace.at(-1).us=101;
  assert.equal(replay(trace,100).net.low,0);
});
test('all triples against exhaustive integer-time trajectories',()=>{
  const phase=['00','01','11','10'];
  let cases=0;
  for(let gap=1;gap<=4;gap++) for(let end=2;end<=7;end++) for(let mid=1;mid<end;mid++) {
    const table=new Map();
    function enumerate(t,next,n,middle) {
      if(t===mid) middle=phase[(n+8)%4];
      if(t===end) {
        const key=middle+phase[(n+8)%4];
        if(!table.has(key)) table.set(key,new Set());
        table.get(key).add(n);
        return;
      }
      enumerate(t+1,next,n,middle);
      if(t+1>=next) for(const d of [-1,1]) enumerate(t+1,t+1+gap,n+d,middle);
    }
    enumerate(0,1,0);
    for(const b of phase) for(const c of phase) {
      const {net}=replay([{us:0,ab:'00'},{us:mid,ab:b},{us:end,ab:c}],gap);
      const truth=[...(table.get(b+c)||[])].sort((a,b)=>a-b);
      const predicted=[];
      if(net) for(let n=net.low;n<=net.high;n+=net.stride) predicted.push(n);
      assert.deepEqual(predicted,truth,JSON.stringify({gap,mid,end,b,c}));
      cases++;
    }
  }
  assert.equal(cases,1344);
});
const seq=(...phases)=>phases.map((ab,i)=>({ab,us:i*100}));
test('reversal cancels without inventing missed edges',()=>{
  assert.deepEqual(replay(seq('00','01','11','01','00'),100).net,{low:0,high:0,stride:4});
});
test('identical endpoints, three timing regimes',()=>{
  for (const [us,expected] of [[100,[]],[101,[-2,2]],[501,[-6,-2,2,6]]]) {
    const result=replay([{us:0,ab:'00'},{us,ab:'11'}],100);
    assert.deepEqual(result.steps[0].possible,expected);
    if (!expected.length) assert.equal(result.net,null);
  }
});
test('stationary-looking data can hide a whole turn of electrical phase',()=>{
  assert.deepEqual(replay([{us:0,ab:'00'},{us:400,ab:'00'}],100).steps[0].possible,[-4,0,4]);
});
test('exhaustive comparison against an independent forward/backward path walk',()=>{
  const next={'00':'01','01':'11','11':'10','10':'00'};
  const back=Object.fromEntries(Object.entries(next).map(([a,b])=>[b,a]));
  for(const ab of Object.keys(next)) for(let cap=1;cap<=8;cap++) {
    const paths=new Map(Object.keys(next).map(k=>[k,new Set()]));
    function walk(p,n,left){
      paths.get(p).add(n);
      if(left){walk(next[p],n+1,left-1);walk(back[p],n-1,left-1)}
    }
    walk(ab,0,cap);
    for(const [end,values] of paths)
      assert.deepEqual(replay([{us:0,ab},{us:cap*100,ab:end}],100).steps[0].possible,[...values].sort((a,b)=>a-b));
  }
});
test('invalid samples never turn into a count',()=>{
  assert.throws(()=>replay(seq('00','12'),100));
  assert.throws(()=>replay(seq('00','10'),0));
  assert.throws(()=>replay(seq('00','10').reverse(),100));
});
