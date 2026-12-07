import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, calculateByLength, EXAMPLE } from '../src/solver.js';

test('wire and gas use half the tip cut and one tip per pile in both layouts', async () => {
  const config = {
    ...EXAMPLE,
    rows: [
      {length: 6100, quantity: 3},
      {length: 15200, quantity: 7},
    ],
    plate: {length: 400, width: 80, perJoint: 6},
  };
  const ordinary = await calculate(config);
  const byLength = calculateByLength(config);
  assert.deepEqual(ordinary.welding, byLength.welding);
  const {welding} = ordinary;
  assert.equal(welding.seamMetresPerPile, 0.65);
  assert.equal(welding.seamMetres, 6.5);
  for (const [actual, expected] of [
    [welding.wireKgPerPile, 0.208], [welding.wireKg, 2.08],
    [welding.gasLitresPerPile, 0.9152], [welding.gasLitres, 9.152],
  ]) assert.ok(Math.abs(actual - expected) < 1e-12);
});

test('legacy orders without a tip length have no welding totals', async () => {
  const {tipCutLength, ...legacy} = EXAMPLE;
  assert.equal((await calculate(legacy)).welding, null);
});
