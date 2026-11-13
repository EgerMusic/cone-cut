import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate,validate,EXAMPLE} from '../src/solver.js';
const base={...EXAMPLE,stock:10000,clamp:0,gap:0,allowance:0,saving:0,rows:[{length:5000,quantity:2}]};
test('two straight blanks fill one pipe',()=>{const r=calculate(base);assert.equal(r.ordinary.count,1);assert.equal(r.ordinary.offcut,0);assert.equal(r.ordinary.utilization,100);assert.equal(r.ordinary.optimal,true)});
test('a pair can reduce procurement by one pipe',()=>{const c={...base,cone:1000,saving:1000,rows:[{length:5500,quantity:2}]};const r=calculate(c);assert.equal(r.ordinary.count,2);assert.equal(r.paired.count,1);assert.equal(r.paired.pairs,1);assert.equal(r.paired.offcut,0);assert.equal(r.paired.optimal,true)});
test('allowance and gap are charged correctly',()=>{const c={...base,stock:12000,gap:100,allowance:200,saving:500,rows:[{length:5000,quantity:2},{length:1000,quantity:1}]};const r=calculate(c);assert.equal(r.paired.count,1);assert.equal(r.paired.net,10500);assert.equal(r.paired.process,300);assert.equal(r.paired.offcut,1200);assert.equal(r.paired.waste,1500)});
test('every item occurs exactly once and every bin fits',()=>{const r=calculate(EXAMPLE);for(const mode of [r.ordinary,r.paired]){assert.equal(mode.bins.flatMap(b=>b.blocks.flatMap(x=>x.members)).length,20);for(const b of mode.bins){assert.ok(b.occupied<=EXAMPLE.stock-EXAMPLE.clamp);assert.ok(b.offcut>=0);assert.equal(b.net+b.process+b.offcut+EXAMPLE.clamp,EXAMPLE.stock)}}});
test('invalid geometry and impossible blanks are rejected',()=>{assert.ok(validate({...base,saving:600}).length);assert.ok(validate({...base,rows:[{length:11000,quantity:1}]}).length);assert.ok(validate({...base,rows:[{length:4000,quantity:1.5}]}).length)});

