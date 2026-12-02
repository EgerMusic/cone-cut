import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, calculateByLength, validate } from '../src/solver.js';

const order = {
  stock: 12000,
  diameter: 325,
  tipCutLength: 1300,
  rows: [{length: 3000, quantity: 2}],
};

test('a 3000 mm pile uses the three-piece capacity with gaps, even on a partly loaded pipe', async () => {
  const {offcut, labor} = await calculate(order);
  assert.equal(offcut, 5990);
  assert.deepEqual(labor, {tipCutLength: 1300, tipCutMinutes: 1, plateCutLength: 0, minutes: 28 / 3, positions: [{
    length: 3000, cutLength: 3000, quantity: 2, piecesPerPipe: 3, setupMinutes: 5 / 3,
    plateCutMinutes: 0, cutMinutes: 1, minutesPerPile: 14 / 3, minutes: 28 / 3,
  }]});
});

test('duplicate lengths are combined, and one 2600 mm tip length applies to all piles', async () => {
  const rows = [
    {length: 3000, quantity: 4},
    {length: 3000, quantity: 1},
    {length: 4200, quantity: 2},
  ];
  const {labor} = await calculate({...order, tipCutLength: 2600, rows});
  assert.deepEqual(labor.positions.map(p => [p.length, p.quantity, p.minutesPerPile]), [
    [4200, 2, 6.5],
    [3000, 5, 17 / 3],
  ]);
  assert.ok(Math.abs(labor.minutes - (13 + 5 * 17 / 3)) < 1e-10);
});

test('labor is the same in both plans, regardless of mixed stock pipes', async () => {
  const config = {...order, rows: [
    {length: 6200, quantity: 2},
    {length: 5700, quantity: 2},
  ]};
  const ordinary = await calculate(config);
  const byLength = calculateByLength(config);
  assert.equal(ordinary.count, 2);
  assert.equal(byLength.count, 3);
  assert.deepEqual(ordinary.labor, byLength.labor);
  assert.equal(ordinary.labor.minutes, 27);
});

test('the 12 m section of each compound pile adds no cutting labor', async () => {
  const config = {
    ...order,
    rows: [{length: 15200, quantity: 3}],
    plate: {length: 1190, width: 80, perJoint: 6},
  };
  const {labor} = await calculate(config);
  const plateCutMinutes = 15240 / 1300;
  assert.equal(labor.positions[0].cutLength, 3200);
  assert.equal(labor.positions[0].piecesPerPipe, 3);
  assert.ok(Math.abs(labor.positions[0].setupMinutes - 5 / 3) < 1e-10);
  assert.equal(labor.positions[0].quantity, 3);
  assert.ok(Math.abs(labor.minutes - (14 + 3 * plateCutMinutes)) < 1e-10);

  const longerStock = await calculate({...config, stock: 15200, rows: [{...config.rows[0], quantity: 1}]});
  assert.equal(longerStock.labor.positions[0].piecesPerPipe, 4);
  assert.ok(Math.abs(longerStock.labor.minutes - (4.25 + plateCutMinutes)) < 1e-10);
});

test('only compound piles include the perimeter of all six plates even when there are no usable offcuts', async () => {
  const config = {
    ...order,
    stock: 3200,
    rows: [{length: 15200, quantity: 1}, {length: 3000, quantity: 1}],
    plate: {length: 400, width: 80, perJoint: 6},
  };
  const {labor, plates} = await calculate(config);
  assert.equal(plates.shortage, 6);
  assert.equal(labor.plateCutLength, 5760);
  const [compound, plain] = labor.positions;
  assert.equal(compound.plateCutMinutes, 5760 / 1300);
  assert.equal(compound.cutMinutes, 1 + 5760 / 1300);
  assert.equal(plain.plateCutMinutes, 0);
  assert.equal(plain.cutMinutes, 1);
  assert.ok(Math.abs(labor.minutes - (16 + 5760 / 1300)) < 1e-10);
});

test('capacity respects exact fits at one tenth of a millimeter', async () => {
  const {labor} = await calculate({...order, stock: 20.3, rows: [{length: 0.1, quantity: 1}]});
  assert.equal(labor.positions[0].piecesPerPipe, 3);
});

test('rejects invalid shared tip lengths and accepts legacy orders without the field', async () => {
  for (const tipCutLength of [undefined, NaN, 0, -50, Infinity]) {
    assert.ok(validate({...order, tipCutLength}).some(message => message.includes('длину реза наконечника')));
  }
  const legacy = await calculate({stock: order.stock, diameter: order.diameter, rows: order.rows});
  assert.equal(legacy.labor, null);
});
