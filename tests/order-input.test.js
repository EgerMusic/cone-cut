import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PILES, MAX_POSITIONS, parsePastedRows } from '../src/order-input.js';

test('Excel clipboard rows accept headers, Russian decimals and grouped numbers', () => {
  const text = '\uFEFFДлина сваи, мм\tКоличество, шт.\r\n6\u00a0100,5\t2\r\n\r\n4\u202f200.0\t1 200\r\n';
  assert.deepEqual(parsePastedRows(text), [{length: 6100.5, quantity: 2}, {length: 4200, quantity: 1200}]);
});
test('invalid or incomplete ranges are rejected rather than imported in part', () => {
  for (const [text, message] of [
    ['6100\t8\n4200\t', /Строка 2.*количество/],
    ['6100\t8\n4200\t3\tлишний столбец', /Строка 2.*два столбца/],
    ['6 10\t1', /длину/],
    ['1750,12\t1', /0,1 мм/],
    ['6100\t1,5', /целым числом/],
    ['Длина\tКоличество', /два столбца с данными/],
  ]) assert.throws(() => parsePastedRows(text), message);
});
test('Excel import applies order limits to the pasted range', () => {
  assert.deepEqual(parsePastedRows(`1\t${MAX_PILES}`), [{length: 1, quantity: MAX_PILES}]);
  assert.throws(() => parsePastedRows(`1\t${MAX_PILES}\n2\t1`), /можно рассчитать до/);
  assert.throws(() => parsePastedRows('1\t1\n'.repeat(MAX_POSITIONS + 1)), /можно заполнить до/);
});
