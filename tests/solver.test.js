import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calculate, calculateByLength, validate, EXAMPLE } from '../src/solver.js';
import { PILE_GAP, cutPositions } from '../src/cut-lengths.js';
const base = { diameter: 325, stock: 12000, rows: [{ length: 6000, quantity: 2 }] };
function audit(result) {
  const expected = result.config.rows.reduce((s, r) => s + r.quantity, 0);
  const members = result.bins.flatMap(b => b.blocks.flatMap(x => x.members));
  assert.equal(members.length, expected);
  assert.equal(new Set(members.map(m => m.id)).size, expected);
  result.config.rows.forEach((r, i) => assert.equal(members.filter(m => m.row === i + 1).length, r.quantity));
  for (const bin of result.bins) {
    const gapLength = (bin.blocks.length - 1) * PILE_GAP;
    const occupied = Math.round(bin.blocks.reduce((s, b) => s + b.length * 10, gapLength * 10));
    assert.equal(bin.gapLength, gapLength);
    assert.equal(occupied, Math.round(bin.occupied * 10));
    assert.ok(bin.offcut >= 0);
    assert.equal(Math.round((bin.occupied + bin.offcut) * 10), Math.round(result.config.stock * 10));
  }
  assert.ok(result.lowerBound <= result.count);
  assert.equal(result.optimal, result.lowerBound === result.count);
  assert.equal(Math.round((result.net + result.gapTotal + result.offcut) * 10), Math.round(result.stockTotal * 10));
}
test('ordinary packing has no cone constraint or savings', async () => {
  const r = await calculate({ ...base, stock: 12010, cone: 9000 });
  assert.equal(r.count, 1); assert.equal(r.offcut, 0); assert.equal(r.optimal, true); audit(r);
});
test('a 10 mm gap applies only between adjacent pieces in both cutting plans', async () => {
  for (const solve of [calculate, calculateByLength]) {
    const exact = await solve({ ...base, rows: [{length: 5995, quantity: 2}] });
    assert.equal(exact.pileGap, 10);
    assert.equal(exact.count, 1);
    assert.equal(exact.net, 11990);
    assert.equal(exact.gapTotal, 10);
    assert.equal(exact.offcut, 0);
    assert.deepEqual(cutPositions(exact.bins[0].blocks).map(({start, end}) => [start, end]), [[0, 5995], [6005, 12000]]);
    audit(exact);

    const overflow = await solve(base);
    assert.equal(overflow.count, 2);
    assert.equal(overflow.gapTotal, 0);
    const full = await solve({ ...base, rows: [{length: 12000, quantity: 1}] });
    assert.equal(full.count, 1);
    assert.equal(full.offcut, 0);
    assert.equal(full.gapTotal, 0);
    audit(full);
  }
});
test('packing by length preserves full runs and keeps the remaining pieces of each length together', () => {
  const r = calculateByLength({ ...base, rows: [
    { length: 5500, quantity: 3 }, { length: 3200, quantity: 4 },
    { length: 3200, quantity: 1 }, { length: 1400, quantity: 8 },
  ] });
  const lengths = r.bins.map(bin => bin.blocks.map(block => block.length));
  assert.deepEqual(lengths, [
    [5500, 5500], [5500, 3200, 3200], [3200, 3200, 3200], Array(8).fill(1400),
  ]);
  assert.equal(r.mixedCount, 1);
  audit(r);
});
test('packing by length can use more pipes to avoid mixing full runs', async () => {
  const config = { ...base, rows: [{ length: 6100, quantity: 2 }, { length: 5890, quantity: 2 }] };
  const byLength = calculateByLength(config);
  const ordinary = await calculate(config, {}, { previous: byLength });
  assert.equal(byLength.count, 3);
  assert.equal(byLength.mixedCount, 0);
  assert.equal(ordinary.count, 2);
  assert.equal(ordinary.mixedCount, 2);
  audit(byLength);
  audit(ordinary);
});
test('long blanks require separate pipes even when volume bound is lower', async () => {
  const r = await calculate({ ...base, rows: [{ length: 6100, quantity: 100 }] });
  assert.equal(r.count, 100); assert.equal(r.lowerBound, 100); audit(r);
});
test('invalid and incomplete inputs are rejected', async () => {
  for (const c of [null, {}, { ...base, stock: NaN }, { ...base, rows: [] }, { ...base, rows: [null] },
    { ...base, rows: [{ length: 12000.1, quantity: 1 }] }, { ...base, rows: [{ length: 5, quantity: 1.5 }] },
    { ...base, rows: [{ length: 5.55, quantity: 1 }] }]) {
    assert.ok(validate(c).length); await assert.rejects(() => calculate(c));
  }
});
test('tenths of a millimetre fit exactly and 0.1 overflow does not fit', async () => {
  const r = await calculate({ ...base, stock: 1010, rows: [{ length: 666.6, quantity: 3 }, { length: 333.4, quantity: 3 }] });
  assert.equal(r.count, 3); assert.equal(r.offcut, 0); audit(r);
  const overflow = await calculate({ ...base, stock: 1010, rows: [{ length: 500.1, quantity: 2 }] });
  assert.equal(overflow.count, 2); audit(overflow);
});
const benchmark = JSON.parse(fs.readFileSync(new URL('./fixtures/smartcut.json', import.meta.url), 'utf8'));
for (const example of benchmark.cases) test(`equivalent packing on the zero-gap SmartCut fixture: ${example.id}`, async () => {
  const rows = example.rows.map(row => ({ ...row, length: row.length - PILE_GAP }));
  const r = await calculate({ diameter: 325, stock: example.stock - PILE_GAP, rows });
  assert.ok(r.count <= example.smartcut, `${r.count} > SmartCut ${example.smartcut}`);
  assert.equal(r.optimal, true); audit(r);
});
// Independent exhaustive assignment of individual pieces to bins.
function oracle(lengths, capacity) {
  let best = lengths.length; const used = [];
  function visit(i) {
    if (i === lengths.length) { best = Math.min(best, used.length); return; }
    const seen = new Set();
    const additional = lengths[i] + PILE_GAP;
    for (let j = 0; j < used.length; j++) if (!seen.has(used[j]) && used[j] + additional <= capacity) {
      seen.add(used[j]); used[j] += additional; visit(i + 1); used[j] -= additional;
    }
    if (used.length + 1 < best) { used.push(lengths[i]); visit(i + 1); used.pop(); }
  }
  visit(0); return best;
}
test('both complete formulations match an independent oracle on randomized orders', async () => {
  let seed = 23;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (let k = 0; k < 40; k++) {
    const lengths = Array.from({ length: 8 }, () => Math.floor(1 + random() * 9) * 100);
    const c = { diameter: 100, stock: 1000, rows: lengths.map(length => ({ length, quantity: 1 })) };
    for (const patternLimit of [30000, 0]) {
      const r = await calculate(c, { forceMip: true, patternLimit });
      assert.equal(r.count, oracle(lengths, 1000), `${lengths}; ${r.formulation}`);
      assert.equal(r.optimal, true); audit(r);
    }
  }
});
test('a repeated order above the former 32-item limit gets a proven optimum', async () => {
  const r = await calculate({ ...base, rows: [{ length: 6100, quantity: 100 }, { length: 4200, quantity: 100 }, { length: 3000, quantity: 100 }] });
  assert.equal(r.count, 134); assert.equal(r.optimal, true); audit(r);
});
test('a time-limited run keeps a valid incumbent and does not claim an unsupported optimum', async () => {
  const r = await calculate(EXAMPLE, { forceMip: true, timeLimitSeconds: 0 });
  audit(r);
  assert.equal(r.count, 10);
  assert.equal(r.reason, 'time-limit');
  assert.equal(r.optimal, false);
  const improved = await calculate(EXAMPLE, {}, { previous: r });
  audit(improved);
  assert.equal(improved.count, 10);
  assert.equal(improved.optimal, true);
});
test('duplicate lengths and odd quantities retain original order row identities', async () => {
  const r = await calculate({ ...base, rows: [{ length: 3000, quantity: 3 }, { length: 3000, quantity: 4 }, { length: 2000, quantity: 5 }] });
  audit(r);
});
test('5000 pieces at the order limit can be assigned and validated', async () => {
  const c = { ...base, rows: [{ length: 7200, quantity: 2500 }, { length: 4790, quantity: 2500 }] };
  const r = await calculate(c);
  assert.equal(r.count, 2500);
  assert.equal(r.optimal, true);
  assert.equal(r.offcut, 0);
  audit(r);
  assert.ok(validate({ ...c, rows: [...c.rows, { length: 1, quantity: 1 }] }).some(e => e.includes('5000')));
});
test('a restricted set of patterns cannot falsely prove the minimum', async () => {
  const r = await calculate(EXAMPLE, { patternLimit: 0, assignmentColumnLimit: 0 });
  audit(r);
  assert.equal(r.count, 10);
  assert.equal(r.lowerBound, 8);
  assert.equal(r.optimal, false);
  assert.equal(r.reason, 'model-limit');
});
