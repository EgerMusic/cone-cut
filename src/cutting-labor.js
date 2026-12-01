import { pileParts } from './plates.js';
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

export function planCuttingLabor({tipCutLength, stock, rows}) {
  if (tipCutLength === undefined) return null;
  const {deliveryMinutes, loadingMinutes, craneMinutes, cutSpeed} = CUTTING_NORMS;
  const capacity = packedUnits(stock);
  const cutMinutes = tipCutLength / cutSpeed;
  const byLength = new Map();
  for (const {length, quantity} of rows) {
    byLength.set(length, (byLength.get(length) ?? 0) + quantity);
  }
  const positions = [...byLength].sort(([a], [b]) => b - a).map(([length, quantity]) => {
    const cutLength = pileParts(length).at(-1);
    const piecesPerPipe = Math.floor(capacity / packedUnits(cutLength));
    const setupMinutes = (deliveryMinutes + loadingMinutes) / piecesPerPipe;
    const minutesPerPile = setupMinutes + cutMinutes + craneMinutes;
    return {length, cutLength, quantity, piecesPerPipe, setupMinutes, minutesPerPile, minutes: minutesPerPile * quantity};
  });
  const minutes = positions.reduce((sum, position) => sum + position.minutes, 0);
  return {tipCutLength, cutMinutes, positions, minutes};
}
