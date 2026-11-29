import { fmt, groupBins } from './layout.js';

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
  line('КОНТУР / ОБЫЧНЫЙ РАСКРОЙ', 16);
  line(`Исходная труба: ${fmt(result.config.stock)} мм; диаметр: ${fmt(result.config.diameter)} мм`);
  line(`Закупить: ${result.count} труб; сваи: ${result.quantity} шт.`);
  line(`Использование: ${fmt(result.utilization)}%; использовано: ${fmt(result.net)} мм`);
  line(`Остатки: ${fmt(result.offcut)} мм. Пропил, зазоры и торцовка: 0 мм.`);
  line(result.optimal ? 'Минимум труб доказан.' : `Найденный план: ${result.count} труб. Доказанная нижняя граница: ${result.lowerBound}. Минимум пока не доказан.`, 9);
  for (const [i, g] of groupBins(result.bins).entries()) {
    if (y > 235) { doc.addPage(); y = 17; }
    line(`Схема ${i + 1} / ${g.quantity} труб`, 11);
    line(`Занято: ${fmt(g.occupied)} мм; остаток: ${fmt(g.offcut)} мм на трубу`, 9);
    let x = 15;
    for (const [j, block] of g.blocks.entries()) {
      const width = block.length / result.config.stock * 180;
      doc.setFillColor(...(j % 2 ? [107, 116, 129] : [53, 61, 74]));
      doc.rect(x, y, width, 11, 'F');
      if (width > 14) { doc.setTextColor(255); doc.setFontSize(7); doc.text(fmt(block.length), x + width / 2, y + 7, { align: 'center', maxWidth: width - 2 }); }
      x += width;
    }
    if (g.offcut) { doc.setFillColor(240, 225, 221); doc.rect(x, y, g.offcut / result.config.stock * 180, 11, 'F'); }
    doc.setTextColor(35); doc.setDrawColor(180); doc.rect(15, y, 180, 11); y += 18;
    const parts = new Map(); g.blocks.forEach(b => parts.set(b.length, (parts.get(b.length) ?? 0) + 1));
    line([...parts].map(([length, quantity]) => `${fmt(length)} мм × ${quantity}`).join('   |   '), 8); y += 4;
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`КОНТУР • ${i} / ${doc.getNumberOfPages()}`, 15, 289);
  }
  doc.save('КОНТУР-раскрой.pdf');
}
export async function exportExcel(result) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'КОНТУР';
  const summary = wb.addWorksheet('Сводка');
  [['Режим', 'Обычный раскрой'], ['Исходная труба, мм', result.config.stock], ['Диаметр, мм', result.config.diameter],
    ['Труб к закупке', result.count], ['Свай, шт.', result.quantity], ['Закупленная длина, мм', result.stockTotal],
    ['Использовано, мм', result.net], ['Использование, %', result.utilization], ['Остатки, мм', result.offcut],
    ['Пропил / зазоры / торцовка, мм', 0], ['Доказанная нижняя граница, труб', result.lowerBound],
    ['Минимум труб', result.optimal ? 'Доказан' : 'Пока не доказан']].forEach(row => summary.addRow(row));
  summary.columns = [{ width: 43 }, { width: 32 }];
  const order = wb.addWorksheet('Заказ'); order.addRow(['Позиция', 'Длина сваи, мм', 'Количество, шт.']);
  result.config.rows.forEach((r, i) => order.addRow([i + 1, r.length, r.quantity])); order.columns = [{ width: 15 }, { width: 25 }, { width: 25 }];
  const schemes = wb.addWorksheet('Схемы'); schemes.addRow(['Схема', 'Количество труб', 'Длины свай, мм', 'Занято, мм / труба', 'Остаток, мм / труба']);
  groupBins(result.bins).forEach((g, i) => schemes.addRow([i + 1, g.quantity, g.blocks.map(b => fmt(b.length)).join(' + '), g.occupied, g.offcut]));
  schemes.columns = [{ width: 12 }, { width: 22 }, { width: 60 }, { width: 25 }, { width: 25 }];
  const detail = wb.addWorksheet('Детали'); detail.addRow(['Труба', 'Позиция заказа', 'ID сваи', 'Длина, мм', 'Начало, мм', 'Конец, мм']);
  for (const bin of result.bins) { let position = 0; for (const block of bin.blocks) {
    const m = block.members[0], end = Math.round((position + m.length) * 10) / 10;
    detail.addRow([bin.number, m.row, m.id, m.length, position, end]); position = end;
  } }
  detail.columns = Array.from({ length: 6 }, () => ({ width: 22 }));
  for (const sheet of wb.worksheets) {
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF292C33' } };
    sheet.getRow(1).height = 26;
  }
  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = 'КОНТУР-раскрой.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
