export const MAX_POSITIONS = 50;
export const MAX_PILES = 5000;

function asNumber(cell) {
  const value = cell.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!/^(?:\d+|\d{1,3}(?: \d{3})+)(?:[.,]\d+)?$/.test(value)) return NaN;
  return Number(value.replaceAll(' ', '').replace(',', '.'));
}

export function parsePastedRows(text) {
  const rows = [];
  let total = 0;
  for (const [index, line] of text.replace(/^\uFEFF/, '').split(/\r\n|[\r\n]/).entries()) {
    if (!line.trim()) continue;
    const cells = line.split('\t');
    if (!rows.length && cells.length === 2 && /^длин/iu.test(cells[0].trim())
      && /^(?:количество|кол[.\s-]|шт)/iu.test(cells[1].trim())) continue;
    const name = `Строка ${index + 1} в скопированных данных`;
    if (cells.length !== 2) throw new Error(`${name}: нужны два столбца — длина и количество.`);
    const [length, quantity] = cells.map(asNumber);
    if (!Number.isFinite(length) || length < 0.1 || length > 100000 || Math.abs(length * 10 - Math.round(length * 10)) > 1e-6)
      throw new Error(`${name}: введи длину в миллиметрах с точностью до 0,1 мм.`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_PILES)
      throw new Error(`${name}: количество должно быть целым числом от 1 до ${MAX_PILES}.`);
    rows.push({length, quantity});
    total += quantity;
    if (rows.length > MAX_POSITIONS) throw new Error(`В одном заказе можно заполнить до ${MAX_POSITIONS} позиций.`);
    if (total > MAX_PILES) throw new Error(`В одном заказе можно рассчитать до ${MAX_PILES} свай.`);
  }
  if (!rows.length) throw new Error('Скопируй из Excel два столбца с данными: длину и количество.');
  return rows;
}
