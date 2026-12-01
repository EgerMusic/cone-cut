// Нормы из «Нормы на окрашивание.docx», в кг/м² по группам IV, III, II и I.
export const COATINGS = [
  { id: 'unipol-b', name: '«УНИПОЛ» марка Б', norms: [
    [180, [1.28, 0.99, 0.91, 0.84]],
    [240, [1.63, 1.26, 1.16, 1.07]],
    [350, [2.40, 1.86, 1.71, 1.59]],
  ] },
  { id: 'unipol-vse', name: '«УНИПОЛ» марка В-СЭ', norms: [
    [200, [1.26, 0.98, 0.90, 0.83]],
    [350, [2.10, 1.63, 1.50, 1.39]],
  ] },
  { id: 'unipol-epm', name: '«УНИПОЛ» марка ЭП-М', norms: [
    [350, [1.68, 1.30, 1.20, 1.10]],
    [500, [2.35, 1.82, 1.68, 1.55]],
    [750, [3.47, 2.69, 2.48, 2.30]],
  ] },
  { id: 'armokot-01', name: 'Армакот 01', norms: [[80, [0.83, 0.64, 0.59, 0.55]]] },
  { id: 'armokot-f100', name: 'Армакот F100', norms: [[280, [2.19, 1.70, 1.56, 1.41]]] },
  { id: 'epokind-prime', name: 'EpoKIND Prime', norms: [[180, [1.15, 0.89, 0.82, 0.76]]] },
  { id: 'kindur-uv', name: 'KINDUR UV', norms: [[60, [0.40, 0.31, 0.29, 0.27]]] },
];
export const SHOT_RATE = 0.2;

const GROUPS = [
  { name: 'IV', min: 57, max: 114 },
  { name: 'III', min: 159, max: 219 },
  { name: 'II', min: 273, max: 273 },
  { name: 'I', min: 325, max: Infinity },
];

function groupIndex(diameter) {
  return GROUPS.findIndex(({min, max}) => diameter >= min && diameter <= max);
}

export function coatingById(id) {
  return COATINGS.find(coating => coating.id === id);
}

export function validatePainting({painting, diameter, rows}) {
  if (!painting) return [];
  const problems = [];
  const coating = coatingById(painting.coating);
  if (!coating) problems.push('Выбери материал покрытия.');
  else if (!coating.norms.some(([thickness]) => thickness === painting.thickness))
    problems.push('Выбери толщину покрытия для этого материала.');

  if (Number.isFinite(diameter) && groupIndex(diameter) === -1)
    problems.push('Для этого диаметра в таблице покраски нет нормы. Доступны Ø57–114, Ø159–219, Ø273 и Ø325 мм и больше.');

  let hasPaintedPile = false;
  for (const [index, row] of (Array.isArray(rows) ? rows : []).entries()) {
    const length = row?.paintLength;
    if (length === undefined || length === 0) continue;
    if (!Number.isFinite(length) || length < 0 || Math.abs(length * 10 - Math.round(length * 10)) > 1e-6) {
      problems.push(`Укажи длину окраски в позиции ${index + 1} в миллиметрах с точностью до 0,1 мм.`);
    } else if (length > row.length) {
      problems.push(`Длина окраски в позиции ${index + 1} не может превышать длину сваи.`);
    }
    hasPaintedPile = true;
  }
  if (!hasPaintedPile) problems.push('Введи длину окраски хотя бы для одной позиции свай.');
  return problems;
}

function summarizeConsumption(rows, circumference, rate, lengthField) {
  const positions = rows.flatMap((row, i) => {
    const length = row[lengthField];
    if (!length) return [];
    const {quantity} = row;
    const areaPerPile = circumference * length / 1000;
    const area = areaPerPile * quantity;
    return [{
      position: i + 1, length, quantity, areaPerPile, kgPerPile: areaPerPile * rate, area, kg: area * rate,
    }];
  });
  const area = positions.reduce((sum, position) => sum + position.area, 0);
  return { rate, positions, area, kg: area * rate };
}

export function planPainting({painting, diameter, rows}) {
  if (!painting) return null;
  const {name, norms} = coatingById(painting.coating);
  const {thickness} = painting;
  const index = groupIndex(diameter);
  const rate = norms.find(([microns]) => microns === thickness)[1][index];
  const circumference = Math.PI * diameter / 1000;
  return {
    name, thickness, group: GROUPS[index].name,
    ...summarizeConsumption(rows, circumference, rate, 'paintLength'),
    shot: summarizeConsumption(rows, circumference, SHOT_RATE, 'length'),
  };
}
