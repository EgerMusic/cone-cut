import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, calculateByLength, validate } from '../src/solver.js';
import { pileParts, planPlates, platesPerBand } from '../src/plates.js';
import { groupBins } from '../src/layout.js';

const order = {
  stock: 12000, diameter: 325, rows: [{ length: 15200, quantity: 3 }],
  plate: { length: 1180, width: 80, perJoint: 6 },
};

test('one fixed 12 m part and one remainder, with a maximum of two parts', () => {
  assert.deepEqual(pileParts(12000), [12000]);
  assert.deepEqual(pileParts(15200.1), [12000, 3200.1]);
  assert.deepEqual(pileParts(24000), [12000, 12000]);
  assert.equal(validate({ ...order, rows: [{ length: 24000, quantity: 1 }] }).length, 0);
  assert.ok(validate({ ...order, rows: [{ length: 24000.1, quantity: 1 }] }).some(m => m.includes('две части')));
  assert.deepEqual(validate({ ...order, stock: 10000 }), []);
  assert.ok(validate({ ...order, stock: 3199.9 }).some(m => m.includes('Короткая часть')));
  assert.ok(validate({ ...order, plate: undefined }).some(m => m.includes('на один стык')));
  assert.equal(validate({ ...order, rows: [{ length: 6000, quantity: 1 }], plate: undefined }).length, 0);
});

test('an outside diameter of 325 fits ten 80 mm plates at 15 mm gaps', () => {
  assert.equal(platesPerBand(325, 80), 10);
  assert.equal(platesPerBand(325, 79), 10);
  assert.equal(platesPerBand(325, 77), 11);
  assert.ok(validate({ ...order, plate: { ...order.plate, width: 1010 } }).some(m => m.includes('окружность')));
});

test('three 15.2 m piles share one cutting pipe, two gaps and a 2380 mm tail', async () => {
  const result = await calculate(order);
  assert.equal(result.count, 4);
  assert.equal(result.uncutCount, 3);
  assert.equal(result.bins.length, 1);
  assert.equal(result.quantity, 3);
  assert.equal(result.pieceCount, 6);
  assert.equal(result.net, 45600);
  assert.equal(result.gapTotal, 20);
  assert.equal(result.offcut, 2380);
  assert.equal(result.plates.joints, 3);
  assert.equal(result.plates.required, 18);
  assert.equal(result.plates.made, 18);
  assert.equal(result.plates.shortage, 0);
  assert.equal(result.plates.remaining, 0);
  const pieces = result.bins.flatMap(b => b.blocks.flatMap(x => x.members));
  assert.deepEqual(pieces.map(p => [p.pileId, p.part, p.partCount, p.length]), [
    ['1.1', 2, 2, 3200], ['1.2', 2, 2, 3200], ['1.3', 2, 2, 3200],
  ]);
  assert.deepEqual(result.bins.find(b => b.plateCut).plateCut, {
    bands: 2, quantity: 18, lastBand: 8, start: 9620, end: 12000, reserved: 2380, remaining: 0,
  });
});

test('whole sections add 12 m each to procurement even when cutting stock is shorter', async () => {
  const result = await calculate({ ...order, stock: 10000, plate: { ...order.plate, length: 300 } });
  assert.equal(result.count, 4);
  assert.equal(result.uncutCount, 3);
  assert.equal(result.stockTotal, 46000);
  assert.equal(result.net, 45600);
  assert.equal(result.offcut, 380);
  assert.equal(result.plates.made, 10);
  assert.equal(result.plates.shortage, 8);
});

test('optimizer and longer searches pack only the second parts together with other sizes', async () => {
  const config = { ...order, rows: [{length: 15200, quantity: 2}, {length: 8790, quantity: 2}] };
  const grouped = calculateByLength(config);
  assert.equal(grouped.count, 5);
  const optimized = await calculate(config, {forceMip: true}, {previous: grouped});
  assert.equal(optimized.uncutCount, 2);
  assert.equal(optimized.count, 4);
  assert.equal(optimized.lowerBound, 4);
  assert.equal(optimized.optimal, true);
  assert.deepEqual(optimized.bins.map(bin => bin.blocks.map(block => block.length)), [[8790, 3200], [8790, 3200]]);
  const resumed = await calculate(config, {timeLimitSeconds: 90}, {previous: optimized});
  assert.equal(resumed.count, 4);
  assert.equal(resumed.lowerBound, 4);
});

test('the 20 mm longitudinal gap can make the second band too long', async () => {
  const result = await calculate({ ...order, plate: { ...order.plate, length: 1190 } });
  assert.equal(result.count, 4);
  assert.equal(result.plates.made, 10);
  assert.equal(result.plates.shortage, 8);
  assert.equal(result.plates.bandCount, 1);
  assert.equal(result.plates.remaining, 1190);
});

test('short offcuts are used separately and partial bands are grouped distinctly', () => {
  const bins = [1, 2, 3].map(number => ({
    number, occupied: 10790, offcut: 1210, blocks: [{ length: 10790 }],
  }));
  const result = planPlates(bins, { length: 1200, width: 80, perJoint: 6 }, 325, 2);
  assert.equal(result.bandCount, 2);
  assert.equal(result.made, 12);
  assert.equal(result.reserved, 2400);
  assert.equal(bins[0].plateCut.lastBand, 10);
  assert.equal(bins[1].plateCut.lastBand, 2);
  assert.equal(bins[2].plateCut, undefined);
  assert.equal(groupBins(bins).length, 3);
});
