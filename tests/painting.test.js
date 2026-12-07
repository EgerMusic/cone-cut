import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, validate } from '../src/solver.js';

const order = {
  stock: 12000,
  diameter: 325,
  rows: [
    { length: 6000, quantity: 3, paintLength: 2000 },
    { length: 4500, quantity: 2 },
    { length: 15200, quantity: 1, paintLength: 13000 },
  ],
  plate: { length: 100, width: 80, perJoint: 6 },
  painting: { coating: 'unipol-b', thickness: 240 },
};

test('painting totals account for quantities and the full length of a compound pile', async () => {
  const {painting, count} = await calculate(order);
  const control = await calculate({ ...order, painting: undefined });
  assert.equal(count, control.count);
  assert.equal(control.painting, null);
  assert.equal(painting.group, 'I');
  assert.equal(painting.rate, 1.08);
  assert.deepEqual(painting.positions.map(p => p.position), [1, 3]);
  assert.ok(Math.abs(painting.positions[0].areaPerPile - (Math.PI * 0.65)) < 1e-10);
  assert.ok(Math.abs(painting.positions[0].kg - (Math.PI * 0.65 * 3 * 1.08)) < 1e-10);
  assert.ok(Math.abs(painting.area - (Math.PI * 0.325 * 19)) < 1e-10);
  assert.ok(Math.abs(painting.kg - (Math.PI * 0.325 * 19 * 1.08)) < 1e-10);
});

test('shot consumption uses the full length of every pile in the order', async () => {
  const rows = [{ length: 9000, quantity: 2, paintLength: 2000 }, ...order.rows.slice(1)];
  const {painting} = await calculate({ ...order, rows });
  const {shot} = painting;
  assert.equal(shot.rate, 0.2);
  assert.deepEqual(shot.positions.map(p => p.length), [9000, 4500, 15200]);
  const circumference = Math.PI * 0.325;
  assert.ok(Math.abs(shot.positions[0].kgPerPile - (circumference * 9 * 0.2)) < 1e-10);
  assert.ok(Math.abs(shot.area - (circumference * (9 * 2 + 4.5 * 2 + 15.2))) < 1e-10);
  assert.ok(Math.abs(shot.kg - (shot.area * 0.2)) < 1e-10);
  assert.equal(painting.positions[0].length, 2000);
});

test('paint rates follow the three diameter groups, with the higher rate at Ø159', async () => {
  for (const [diameter, group, rate] of [
    [57, 'III', 2.19], [159, 'III', 2.19], [159.1, 'II', 1.72], [245, 'II', 1.72],
    [273, 'II', 1.72], [325, 'I', 1.45], [720, 'I', 1.45],
  ]) {
    const config = {
      ...order, diameter, rows: [order.rows[0]],
      painting: { coating: 'armokot-f100', thickness: 280 },
    };
    const {painting} = await calculate(config);
    assert.equal(painting.group, group);
    assert.equal(painting.rate, rate);
  }
});

test('the new coatings offer both thicknesses from the source', async () => {
  for (const [coating, thickness, rate] of [
    ['epokind-250', 100, 0.42], ['epokind-250', 125, 0.42], ['gf-021', 40, 0.37], ['gf-021', 80, 0.74],
  ]) {
    const config = {...order, rows: [order.rows[0]], painting: {coating, thickness}};
    const {painting} = await calculate(config);
    assert.equal(painting.rate, rate);
  }
});

test('paint validation handles unknown norms and invalid lengths', () => {
  const rows = paintLength => [{ length: 4500, quantity: 2, paintLength }];
  for (const diameter of [56.9, 273.1, 299, 324.9, 720.1])
    assert.ok(validate({ ...order, diameter, rows: rows(2000) }).some(message => message.includes('нет нормы')));
  assert.ok(validate({ ...order, painting: { coating: 'unipol-b', thickness: 200 } }).some(message => message.includes('толщину')));
  assert.ok(validate({ ...order, painting: { coating: '', thickness: 0 } }).some(message => message.includes('материал')));
  assert.ok(validate({ ...order, rows: rows(0) }).some(message => message.includes('хотя бы')));
  assert.ok(validate({ ...order, rows: rows(4500.1) }).some(message => message.includes('превышать')));
  for (const paintLength of [-1, 2.01, NaN])
    assert.ok(validate({ ...order, rows: rows(paintLength) }).some(message => message.includes('0,1 мм')));
  assert.deepEqual(validate({ ...order, rows: rows(4500) }), []);
});
