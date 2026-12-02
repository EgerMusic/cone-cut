import { FIRST_PART, pileParts } from './plates.js';
import { packedUnits } from './cut-lengths.js';

export const CUTTING_NORMS = {
  deliveryMinutes: 1.5,
  loadingMinutes: 3.5,
  craneMinutes: 2,
  cutSpeed: 1300,
};

export function validateCuttingLabor(config) {
  if (!Object.hasOwn(config, 'tipCutLength')) return [];
  const {tipCutLength} = config;
  return Number.isFinite(tipCutLength) && tipCutLength > 0 && tipCutLength <= Number.MAX_SAFE_INTEGER
    ? []
    : ['Укажи положительную длину реза наконечника в миллиметрах в верхнем блоке.'];
}

export function planCuttingLabor({tipCutLength, stock, rows, plate}) {
  if (tipCutLength === undefined) return null;
  const {deliveryMinutes, loadingMinutes, craneMinutes, cutSpeed} = CUTTING_NORMS;
  const capacity = packedUnits(stock);
  const tipCutMinutes = tipCutLength / cutSpeed;
  const plateCutLength = rows.some(row => row.length > FIRST_PART) ? 2 * (plate.length + plate.width) * plate.perJoint : 0;
  const byLength = new Map();
  for (const {length, quantity} of rows) {
    byLength.set(length, (byLength.get(length) ?? 0) + quantity);
  }
  const positions = [...byLength].sort(([a], [b]) => b - a).map(([length, quantity]) => {
    const cutLength = pileParts(length).at(-1);
    const piecesPerPipe = Math.floor(capacity / packedUnits(cutLength));
    const setupMinutes = (deliveryMinutes + loadingMinutes) / piecesPerPipe;
    const plateCutMinutes = cutLength < length ? plateCutLength / cutSpeed : 0;
    const cutMinutes = tipCutMinutes + plateCutMinutes;
    const minutesPerPile = setupMinutes + cutMinutes + craneMinutes;
    return {length, cutLength, quantity, piecesPerPipe, setupMinutes, plateCutMinutes, cutMinutes, minutesPerPile, minutes: minutesPerPile * quantity};
  });
  const minutes = positions.reduce((sum, position) => sum + position.minutes, 0);
  return {tipCutLength, tipCutMinutes, plateCutLength, positions, minutes};
}
