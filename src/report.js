import { fmt, groupBins, pipeWord } from './layout.js';
import { pileParts } from './plates.js';

export async function exportPdf(result) {
  const { jsPDF } = await import('jspdf');
  const response = await fetch(import.meta.env.BASE_URL + 'fonts/ContourReport-Regular.ttf');
  if (!response.ok) throw new Error('Не удалось загрузить шрифт PDF.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const doc = new jsPDF({ unit: 'mm', format: 'a4', putOnlyUsedFonts: true, compress: true });
  doc.addFileToVFS('ContourReport.ttf', btoa(binary));
  doc.addFont('ContourReport.ttf', 'ContourReport', 'normal');
  doc.setFont('ContourReport', 'normal');
  let y = 17;
  const line = (text, size = 10) => {
    doc.setFontSize(size);
    for (const part of doc.splitTextToSize(text, 180)) {
      if (y > 278) { doc.addPage(); y = 17; }
      doc.text(part, 15, y); y += size * .48;
    }
    y += 4;
  };
  const plates = result.plates;
  const title = plates ? 'СОСТАВНЫЕ СВАИ И ПЛАСТИНЫ' : 'ОБЫЧНЫЙ РАСКРОЙ';
  line(`КОНТУР / ${title}`, 16);
  line(`Исходная труба: ${fmt(result.config.stock)} мм; диаметр: ${fmt(result.config.diameter)} мм`);
  line(`Труб к закупке${plates ? ' под сваи' : ''}: ${fmt(result.count)}. Свай: ${fmt(result.quantity)} шт.`);
  line(`Использование: ${fmt(result.utilization)}%; использовано: ${fmt(result.net)} мм`);
  line(`Остатки${plates ? ' до пластин' : ''}: ${fmt(result.offcut)} мм. Пропил, зазоры и торцовка для свай: 0 мм.`);
  line(result.optimal ? 'Минимум труб доказан.' : `Найденный план: ${result.count} труб. Доказанная нижняя граница: ${result.lowerBound}. Минимум пока не доказан.`, 9);
  if (plates) {
    line(`Заготовок: ${fmt(result.pieceCount)}. Стыков: ${fmt(plates.joints)}. Пластина: ${fmt(plates.bandLength)} × ${fmt(plates.width)} мм.`);
    line(`На стык: ${fmt(plates.perJoint)} шт. На отрезок: до ${fmt(plates.perBand)} шт. Зазоры: ${plates.circumferentialGap} мм по окружности, ${plates.axialGap} мм вдоль между отрезками.`);
    line(`Пластин нужно: ${fmt(plates.required)}. Из остатков: ${fmt(plates.made)}. Дефицит: ${fmt(plates.shortage)}. Свободный остаток по длине: ${fmt(plates.remaining)} мм.`);
    for (const [i, row] of result.config.rows.entries()) {
      const parts = pileParts(row.length);
      if (parts.length === 2) line(`Позиция ${i + 1}: ${fmt(row.length)} мм × ${fmt(row.quantity)} шт., части ${parts.map(fmt).join(' + ')} мм.`, 9);
    }
  }
  for (const [i, g] of groupBins(result.bins).entries()) {
    if (y > 235) { doc.addPage(); y = 17; }
    line(`Схема ${i + 1} / ${fmt(g.quantity)} ${pipeWord(g.quantity)}`, 11);
    const cut = g.plateCut;
    const remaining = cut?.remaining ?? g.offcut;
    line(`На сваи: ${fmt(g.occupied)} мм; свободный остаток: ${fmt(remaining)} мм на трубу`, 9);
    let x = 15;
    for (const [j, block] of g.blocks.entries()) {
      const width = block.length / result.config.stock * 180;
      doc.setFillColor(...(j % 2 ? [107, 116, 129] : [53, 61, 74]));
      doc.rect(x, y, width, 11, 'F');
      if (width > 14) { doc.setTextColor(255); doc.setFontSize(7); doc.text(fmt(block.length), x + width / 2, y + 7, { align: 'center', maxWidth: width - 2 }); }
      x += width;
    }
    if (cut) {
      const width = cut.reserved / result.config.stock * 180;
      doc.setFillColor(137, 81, 30); doc.rect(x, y, width, 11, 'F'); x += width;
    }
    if (remaining) { doc.setFillColor(240, 225, 221); doc.rect(x, y, remaining / result.config.stock * 180, 11, 'F'); }
    doc.setTextColor(35); doc.setDrawColor(180); doc.rect(15, y, 180, 11); y += 18;
    const parts = new Map(); g.blocks.forEach(b => parts.set(b.length, (parts.get(b.length) ?? 0) + 1));
    line([...parts].map(([length, quantity]) => `${fmt(length)} мм × ${quantity}`).join('   |   '), 8); y += 4;
    if (cut) line(`Пластины на трубу: ${fmt(cut.quantity)} шт. Отрезков: ${fmt(cut.bands)}. Первый от ${fmt(cut.start)} мм, шаг ${fmt(plates.bandLength + plates.axialGap)} мм. На последнем: ${fmt(cut.lastBand)} шт.`, 9);
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`КОНТУР • ${i} / ${doc.getNumberOfPages()}`, 15, 289);
  }
  doc.save('КОНТУР-раскрой.pdf');
}
export async function exportExcel(result) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'КОНТУР';
  const plates = result.plates;
  const summary = wb.addWorksheet('Сводка');
  [['Режим', plates ? 'Раскрой составных свай' : 'Обычный раскрой'], ['Исходная труба, мм', result.config.stock], ['Диаметр, мм', result.config.diameter],
    ['Труб к закупке', result.count], ['Свай, шт.', result.quantity], ['Закупленная длина, мм', result.stockTotal],
    ['Использовано, мм', result.net], ['Использование, %', result.utilization], ['Остатки, мм', result.offcut],
    ['Пропил / зазоры / торцовка свай, мм', 0], ['Доказанная нижняя граница, труб', result.lowerBound],
    ['Минимум труб', result.optimal ? 'Доказан' : 'Пока не доказан']].forEach(row => summary.addRow(row));
  if (plates) [
    ['Заготовок, шт.', result.pieceCount], ['Стыков, шт.', plates.joints], ['Пластин требуется, шт.', plates.required],
    ['Пластин из остатков, шт.', plates.made], ['Дефицит пластин, шт.', plates.shortage],
    ['Длина пластины вдоль трубы, мм', plates.bandLength], ['Ширина пластины по дуге, мм', plates.width],
    ['Пластин на стык, шт.', plates.perJoint], ['Пластин на отрезке, шт.', plates.perBand],
    ['Промежуток по окружности, мм', plates.circumferentialGap], ['Между отрезками под пластины, мм', plates.axialGap],
    ['Отведено под пластины, мм', plates.reserved], ['Свободный остаток после пластин, мм', plates.remaining],
  ].forEach(row => summary.addRow(row));
  summary.columns = [{ width: 43 }, { width: 32 }];
  const order = wb.addWorksheet('Заказ'); order.addRow(['Позиция', 'Длина сваи, мм', 'Количество, шт.', 'Часть 1, мм', 'Часть 2, мм', 'Стыков, шт.', 'Пластин, шт.']);
  result.config.rows.forEach((r, i) => {
    const [first, second] = pileParts(r.length);
    order.addRow([i + 1, r.length, r.quantity, first, second, second ? r.quantity : 0, second ? r.quantity * plates.perJoint : 0]);
  });
  order.columns = [{ width: 15 }, ...Array.from({ length: 6 }, () => ({ width: 22 }))];
  const schemes = wb.addWorksheet('Схемы'); schemes.addRow(['Схема', 'Количество труб', 'Длины заготовок, мм', 'Занято сваями, мм / труба', 'Пластин, шт. / труба', 'Свободный остаток, мм / труба']);
  groupBins(result.bins).forEach((g, i) => schemes.addRow([i + 1, g.quantity, g.blocks.map(b => fmt(b.length)).join(' + '), g.occupied, g.plateCut?.quantity ?? 0, g.plateCut?.remaining ?? g.offcut]));
  schemes.columns = [{ width: 12 }, { width: 22 }, { width: 60 }, { width: 30 }, { width: 28 }, { width: 36 }];
  const detail = wb.addWorksheet('Детали'); detail.addRow(['Труба', 'Позиция заказа', 'ID сваи', 'Часть', 'Длина, мм', 'Начало, мм', 'Конец, мм']);
  for (const bin of result.bins) { let position = 0; for (const block of bin.blocks) {
    const m = block.members[0], end = Math.round((position + m.length) * 10) / 10;
    detail.addRow([bin.number, m.row, m.pileId, `${m.part} / ${m.partCount}`, m.length, position, end]); position = end;
  } }
  detail.columns = Array.from({ length: 7 }, () => ({ width: 22 }));
  if (plates) {
    const cuts = wb.addWorksheet('Пластины');
    cuts.addRow(['Труба', 'Начало первого, мм', 'Длина отрезка, мм', 'Шаг, мм', 'Отрезков, шт.', 'Пластин на полном отрезке', 'Пластин на последнем', 'Всего пластин', 'Конец последнего, мм', 'Свободный остаток, мм']);
    for (const bin of result.bins) {
      const cut = bin.plateCut;
      if (cut) cuts.addRow([bin.number, cut.start, plates.bandLength, plates.bandLength + plates.axialGap, cut.bands, plates.perBand, cut.lastBand, cut.quantity, cut.end, cut.remaining]);
    }
    cuts.columns = Array.from({ length: 10 }, () => ({ width: 27 }));
  }
  for (const sheet of wb.worksheets) {
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF292C33' } };
    sheet.getRow(1).height = 26;
  }
  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = 'КОНТУР-раскрой.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
