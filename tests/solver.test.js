import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, validate, EXAMPLE, pairSaving } from '../src/solver.js';
const base = { diameter: 325, thickness: 8, cone: 500, stock: 10000, rows: [{ length: 5000, quantity: 2 }] };
test('two ordinary blanks fill one pipe', () => { const r = calculate(base); assert.equal(r.ordinary.count, 1); assert.equal(r.ordinary.offcut, 0); assert.equal(r.ordinary.optimal, true); });
test('500 mm cones use 600 mm together, saving 400 mm', () => { const c = { ...base, rows: [{ length: 5200, quantity: 2 }] }, r = calculate(c); assert.equal(pairSaving(c), 400); assert.equal(r.ordinary.count, 2); assert.equal(r.paired.count, 1); assert.equal(r.paired.bins[0].occupied, 10000); assert.equal(r.paired.pairs, 1); });
test('no kerf, gap or clamp is charged', () => { const c = { ...base, stock: 12000, rows: [{ length: 5000, quantity: 2 }, { length: 1000, quantity: 1 }] }, r = calculate(c); assert.equal(r.paired.net, 10600); assert.equal(r.paired.offcut, 1400); assert.equal(r.paired.waste, 1400); });
test('every item occurs once and every pipe fits', () => { const r = calculate(EXAMPLE); for (const mode of [r.ordinary, r.paired]) { assert.equal(mode.bins.flatMap(b => b.blocks.flatMap(x => x.members)).length, 20); for (const b of mode.bins) { assert.ok(b.occupied <= EXAMPLE.stock); assert.ok(b.offcut >= 0); assert.equal(b.occupied + b.offcut, EXAMPLE.stock); } } });
test('impossible inputs are rejected', () => { assert.ok(validate({ ...base, cone: 99 }).length); assert.ok(validate({ ...base, rows: [{ length: 11000, quantity: 1 }] }).length); assert.ok(validate({ ...base, rows: [{ length: 4000, quantity: 1.5 }] }).length); });

// Independent set-partition oracle: assign individual items directly to pipes.
// It never preselects pairs or generates the solver's cutting patterns.
function oracle(lengths, capacity, saving) {
  let best=lengths.length;
  const bins=[];
  function visit(i){
    if(i===lengths.length){best=Math.min(best,bins.length);return;}
    const seen=new Set();
    for(const b of bins){
      const key=b.sum+','+b.n;if(seen.has(key))continue;seen.add(key);
      if(b.sum+lengths[i]-Math.floor((b.n+1)/2)*saving<=capacity){b.sum+=lengths[i];b.n++;visit(i+1);b.sum-=lengths[i];b.n--;}
    }
    if(bins.length+1<best){bins.push({sum:lengths[i],n:1});visit(i+1);bins.pop();}
  }
  visit(0);return best;
}
test('both search methods agree with an independent exhaustive oracle',()=>{
  let seed=3107;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let trial=0;trial<40;trial++){
    const lengths=Array.from({length:7},()=>Math.floor(2+random()*8)*100);
    const c={diameter:100,cone:200,stock:1000,rows:lengths.map(length=>({length,quantity:1}))};
    for(const options of [{},{patternMinItems:0,exactLimit:0}]){
      const r=calculate(c,options);
      for(const [key,saving] of [['ordinary',0],['paired',100]]){
        const expected=oracle(lengths,1000,saving);
        assert.equal(r[key].count,expected,`${trial}: ${key} ${lengths}`);
        assert.equal(r[key].optimal,true);
        assert.ok(r[key].lowerBound<=expected);
      }
    }
  }
});
test('repeated large order preserves every quantity and all capacity balances',()=>{
  const c={...EXAMPLE,rows:[{length:6100,quantity:100},{length:4200,quantity:100},{length:3000,quantity:100}]};
  const r=calculate(c);
  for(const key of ['ordinary','paired']){
    const a=r[key];assert.ok(a.lowerBound<=a.count);
    const members=a.bins.flatMap(b=>b.blocks.flatMap(x=>x.members));
    assert.equal(new Set(members.map(m=>m.id)).size,300);
    for(const row of c.rows)assert.equal(members.filter(m=>m.length===row.length).length,row.quantity);
    for(const bin of a.bins){assert.ok(bin.offcut>=0);assert.equal(bin.occupied+bin.offcut,c.stock);}
    assert.equal(a.stockTotal,a.net+a.offcut);
  }
});
