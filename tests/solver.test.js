import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, validate, EXAMPLE, pairSaving } from '../src/solver.js';
const base = { diameter: 325, thickness: 8, cone: 500, stock: 10000, rows: [{ length: 5000, quantity: 2 }] };
test('two ordinary blanks fill one pipe', () => { const r = calculate(base); assert.equal(r.ordinary.count, 1); assert.equal(r.ordinary.offcut, 0); assert.equal(r.ordinary.optimal, true); });
test('500 mm cones use 600 mm together, saving 400 mm', () => { const c = { ...base, rows: [{ length: 5200, quantity: 2 }] }, r = calculate(c); assert.equal(pairSaving(c), 400); assert.equal(r.ordinary.count, 2); assert.equal(r.paired.count, 1); assert.equal(r.paired.bins[0].occupied, 10000); assert.equal(r.paired.pairs, 1); });
test('no kerf, gap or clamp is charged', () => { const c = { ...base, stock: 12000, rows: [{ length: 5000, quantity: 2 }, { length: 1000, quantity: 1 }] }, r = calculate(c); assert.equal(r.paired.net, 10600); assert.equal(r.paired.offcut, 1400); assert.equal(r.paired.waste, 1400); });
test('every item occurs once and every pipe fits', () => { const r = calculate(EXAMPLE); for (const mode of [r.ordinary, r.paired]) { assert.equal(mode.bins.flatMap(b => b.blocks.flatMap(x => x.members)).length, 20); for (const b of mode.bins) { assert.ok(b.occupied <= EXAMPLE.stock); assert.ok(b.offcut >= 0); assert.equal(b.occupied + b.offcut, EXAMPLE.stock); } } });
test('impossible inputs are rejected', () => { assert.ok(validate({ ...base, cone: 99 }).length); assert.ok(validate({ ...base, rows: [{ length: 11000, quantity: 1 }] }).length); assert.ok(validate({ ...base, rows: [{ length: 4000, quantity: 1.5 }] }).length); });
