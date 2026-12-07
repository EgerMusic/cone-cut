import { fmt, fmtDuration, fmtMeasure, groupBins, pipeWord } from './layout.js';
import { FIRST_PART, pileParts } from './plates.js';
import { CUTTING_NORMS } from './cutting-labor.js';
import { cutPositions } from './cut-lengths.js';
import { WELDING_NORMS } from './welding.js';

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
  const {labor, welding} = result;
  const title = result.byLength ? 'РАСКРОЙ ПО ДЛИНАМ' : plates ? 'СОСТАВНЫЕ СВАИ И ПЛАСТИНЫ' : 'ОБЫЧНЫЙ РАСКРОЙ';
  line(`КОНТУР / ${title}`, 16);
  line(`Труба под раскрой — ${fmt(result.config.stock)} мм. Диаметр — ${fmt(result.config.diameter)} мм.`);
  line(`Труб к закупке${plates ? ' под сваи' : ''}: ${fmt(result.count)}. Свай: ${fmt(result.quantity)} шт.`);
  if (result.uncutCount) {
    line(`Целые секции — ${fmt(result.uncutCount)} шт. по ${fmt(FIRST_PART)} мм. Под раскрой — ${fmt(result.bins.length)} шт. по ${fmt(result.config.stock)} мм.`);
  }
  line(`Использование: ${fmt(result.utilization)}%; использовано: ${fmt(result.net)} мм`);
  line(`Остаток${plates ? ' до пластин' : ''} — ${fmt(result.offcut)} мм. Зазор между заготовками — ${fmt(result.pileGap)} мм, всего в зазорах ${fmt(result.gapTotal)} мм.`);
  if (result.byLength) line('Полные серии режутся отдельно. Совмещаются только неполные серии, которые помещаются вместе.', 9);
  else line(result.optimal ? 'Минимум труб доказан.' : `Найденный план: ${result.count} труб. Доказанная нижняя граница: ${result.lowerBound}. Минимум пока не доказан.`, 9);
  line(`Труб со смешанными длинами — ${fmt(result.mixedCount)}.`, 9);
  if (plates) {
    line(`Заготовок в раскрое — ${fmt(result.quantity)}. Стыков — ${fmt(plates.joints)}. Размер пластины — ${fmt(plates.bandLength)} × ${fmt(plates.width)} мм.`);
    line(`На стык: ${fmt(plates.perJoint)} шт. На отрезок: до ${fmt(plates.perBand)} шт. Зазоры: ${plates.circumferentialGap} мм по окружности, ${plates.axialGap} мм вдоль между отрезками.`);
    line(`Пластин нужно: ${fmt(plates.required)}. Из остатков: ${fmt(plates.made)}. Дефицит: ${fmt(plates.shortage)}. Свободный остаток по длине: ${fmt(plates.remaining)} мм.`);
    for (const [i, row] of result.config.rows.entries()) {
      const parts = pileParts(row.length);
      if (parts.length === 2) line(`Позиция ${i + 1}. ${fmt(row.length)} мм × ${fmt(row.quantity)} шт. Целая секция ${fmt(parts[0])} мм, в раскрое ${fmt(parts[1])} мм.`, 9);
    }
  }
  const painting = result.painting;
  if (painting) {
    const {shot} = painting;
    if (y > 235) { doc.addPage(); y = 17; }
    line('ПОКРАСКА', 13);
    line(`${painting.name}, ${fmt(painting.thickness)} мкм, группа ${painting.group}, норма ${fmtMeasure(painting.rate)} кг/м².`);
    line(`Краска на заказ — ${fmtMeasure(painting.kg)} кг на ${fmtMeasure(painting.area)} м².`);
    line(`Дробь на заказ — ${fmtMeasure(shot.kg)} кг на ${fmtMeasure(shot.area)} м². Норма ${fmtMeasure(shot.rate)} кг/м² по полной длине всех свай.`);
    if (y > 252) { doc.addPage(); y = 17; }
    line('Расход краски по позициям', 11);
    for (const p of painting.positions) {
      line(`Позиция ${p.position}. Длина окраски ${fmt(p.length)} мм, ${fmt(p.quantity)} шт. На сваю ${fmtMeasure(p.areaPerPile)} м² и ${fmtMeasure(p.kgPerPile)} кг. На позицию ${fmtMeasure(p.area)} м² и ${fmtMeasure(p.kg)} кг.`, 9);
    }
    if (y > 252) { doc.addPage(); y = 17; }
    line('Расход дроби по позициям', 11);
    for (const p of shot.positions) {
      line(`Позиция ${p.position}. Длина сваи ${fmt(p.length)} мм, ${fmt(p.quantity)} шт. Дроби на сваю ${fmtMeasure(p.kgPerPile)} кг, на позицию ${fmtMeasure(p.kg)} кг.`, 9);
    }
  }
  if (labor) {
    if (y > 235) { doc.addPage(); y = 17; }
    line('ТРУДОЁМКОСТЬ ПОРЕЗКИ', 13);
    line(`На весь заказ по нормам — ${fmtDuration(labor.minutes)}.`);
    const {deliveryMinutes, loadingMinutes, craneMinutes, cutSpeed} = CUTTING_NORMS;
    line(`Длина реза наконечника — ${fmtMeasure(labor.tipCutLength)} мм. Скорость резки — ${fmt(cutSpeed)} мм/мин. Рез наконечника — ${fmtDuration(labor.tipCutMinutes)} на сваю, кран — ${fmt(craneMinutes)} мин на сваю.`, 9);
    if (labor.plateCutLength) line(`Длина реза пластин на стык — ${fmtMeasure(labor.plateCutLength)} мм по полным периметрам.`, 9);
    line(`Подача и установка — ${fmt(deliveryMinutes + loadingMinutes)} мин, разделённых на вместимость трубы для одной длины. Для составных свай учитывается короткая часть.`, 9);
    for (const p of labor.positions) {
      const cutLabel = p.cutLength < p.length ? ` В раскрое ${fmt(p.cutLength)} мм.` : '';
      const plateLabel = p.plateCutMinutes ? ` (пластины — ${fmtDuration(p.plateCutMinutes)})` : '';
      line(`${fmt(p.length)} мм × ${fmt(p.quantity)} шт.${cutLabel} На трубу — ${fmt(p.piecesPerPipe)} шт. Подача и установка — ${fmtDuration(p.setupMinutes)} на сваю. Рез — ${fmtDuration(p.cutMinutes)}${plateLabel}. Норма на сваю — ${fmtDuration(p.minutesPerPile)}, на партию — ${fmtDuration(p.minutes)}.`, 9);
    }
  }
  if (welding) {
    if (y > 235) { doc.addPage(); y = 17; }
    line('СВАРКА НАКОНЕЧНИКОВ', 13);
    line(`Длина шва на сваю — ${fmtMeasure(welding.seamMetresPerPile)} м. На заказ — ${fmtMeasure(welding.seamMetres)} м.`);
    line(`Проволока на заказ — ${fmtMeasure(welding.wireKg)} кг, на сваю — ${fmtMeasure(welding.wireKgPerPile)} кг. Норма — ${fmtMeasure(WELDING_NORMS.wireKgPerMetre)} кг/м.`);
    line(`Сварочный газ на заказ — ${fmtMeasure(welding.gasLitres)} л, на сваю — ${fmtMeasure(welding.gasLitresPerPile)} л. Норма — ${fmtMeasure(WELDING_NORMS.gasLitresPerKg)} л/кг проволоки.`);
  }
  for (const [i, g] of groupBins(result.bins, result.byLength).entries()) {
    if (y > 235) { doc.addPage(); y = 17; }
    line(`Схема ${i + 1} / ${fmt(g.quantity)} ${pipeWord(g.quantity)}`, 11);
    const cut = g.plateCut;
    const remaining = cut?.remaining ?? g.offcut;
    line(`Занято с зазорами — ${fmt(g.occupied)} мм. Зазоры — ${fmt(g.gapLength)} мм. Свободный остаток — ${fmt(remaining)} мм на трубу.`, 9);
    const scale = 180 / result.config.stock;
    for (const [j, {block, start}] of cutPositions(g.blocks).entries()) {
      const x = 15 + start * scale, width = block.length * scale;
      if (j) {
        const gapWidth = result.pileGap * scale;
        doc.setFillColor(247, 209, 151);
        doc.rect(x - gapWidth, y, gapWidth, 11, 'F');
      }
      doc.setFillColor(...(j % 2 ? [107, 116, 129] : [53, 61, 74]));
      doc.rect(x, y, width, 11, 'F');
      if (width > 14) { doc.setTextColor(255); doc.setFontSize(7); doc.text(fmt(block.length), x + width / 2, y + 7, { align: 'center', maxWidth: width - 2 }); }
    }
    let x = 15 + g.occupied * scale;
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
function addConsumptionRows(sheet, title, consumption, lengthLabel) {
  sheet.addRow([title]).font = { bold: true };
  const header = sheet.addRow(['Позиция', `${lengthLabel}, мм`, 'Свай, шт.', 'Площадь на сваю, м²', 'Расход на сваю, кг', 'Площадь на позицию, м²', 'Расход на позицию, кг']);
  header.font = { bold: true };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9EBEE' } };
  for (const p of consumption.positions)
    sheet.addRow([p.position, p.length, p.quantity, p.areaPerPile, p.kgPerPile, p.area, p.kg]);
  sheet.addRow(['Итого', null, null, null, null, consumption.area, consumption.kg]).font = { bold: true };
}
export async function exportExcel(result) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(); wb.creator = 'КОНТУР';
  const {plates, painting, labor, welding} = result;
  const summary = wb.addWorksheet('Сводка');
  const mode = result.byLength ? 'По длинам' : plates ? 'Раскрой составных свай' : 'Обычный раскрой';
  [['Режим', mode], ['Исходная труба, мм', result.config.stock], ['Диаметр, мм', result.config.diameter],
    ['Труб к закупке', result.count], ['Свай, шт.', result.quantity], ['Закупленная длина, мм', result.stockTotal],
    ['Использовано, мм', result.net], ['Использование, %', result.utilization], ['Остатки, мм', result.offcut],
    ['Пропил / торцовка свай, мм', 0], ['Зазор между заготовками, мм', result.pileGap], ['Всего в зазорах, мм', result.gapTotal],
    ['Труб со смешанными длинами', result.mixedCount]].forEach(row => summary.addRow(row));
  if (!result.byLength) {
    summary.addRow(['Доказанная нижняя граница, труб', result.lowerBound]);
    summary.addRow(['Минимум труб', result.optimal ? 'Доказан' : 'Пока не доказан']);
  }
  if (plates) [
    ['Целых секций 12 000 мм, шт.', result.uncutCount], ['Труб под раскрой, шт.', result.bins.length],
    ['Заготовок в раскрое, шт.', result.quantity], ['Стыков, шт.', plates.joints], ['Пластин требуется, шт.', plates.required],
    ['Пластин из остатков, шт.', plates.made], ['Дефицит пластин, шт.', plates.shortage],
    ['Длина пластины вдоль трубы, мм', plates.bandLength], ['Ширина пластины по дуге, мм', plates.width],
    ['Пластин на стык, шт.', plates.perJoint], ['Пластин на отрезке, шт.', plates.perBand],
    ['Промежуток по окружности, мм', plates.circumferentialGap], ['Между отрезками под пластины, мм', plates.axialGap],
    ['Отведено под пластины, мм', plates.reserved], ['Свободный остаток после пластин, мм', plates.remaining],
  ].forEach(row => summary.addRow(row));
  if (painting) [
    ['Материал покрытия', painting.name], ['Толщина покрытия, мкм', painting.thickness], ['Группа диаметра для окраски', painting.group],
    ['Норма расхода, кг/м²', painting.rate], ['Общая площадь окраски, м²', painting.area], ['Расход покрытия на заказ, кг', painting.kg],
    ['Норма расхода дроби, кг/м²', painting.shot.rate], ['Площадь очистки, м²', painting.shot.area], ['Расход дроби на заказ, кг', painting.shot.kg],
  ].forEach(row => summary.addRow(row));
  if (labor) {
    summary.addRow(['Длина реза наконечника, мм', labor.tipCutLength]);
    if (labor.plateCutLength) summary.addRow(['Длина реза пластин на стык, мм', labor.plateCutLength]);
    summary.addRow(['Трудоёмкость порезки по нормам, мин', labor.minutes]).getCell(2).numFmt = '0.000';
  }
  if (welding) [
    ['Длина шва наконечника на сваю, м', welding.seamMetresPerPile],
    ['Длина швов наконечников на заказ, м', welding.seamMetres],
    ['Норма расхода проволоки, кг/м', WELDING_NORMS.wireKgPerMetre],
    ['Сварочная проволока на сваю, кг', welding.wireKgPerPile],
    ['Сварочная проволока на заказ, кг', welding.wireKg],
    ['Норма расхода сварочного газа, л/кг', WELDING_NORMS.gasLitresPerKg],
    ['Сварочный газ на сваю, л', welding.gasLitresPerPile],
    ['Сварочный газ на заказ, л', welding.gasLitres],
  ].forEach(row => summary.addRow(row).getCell(2).numFmt = '0.000###');
  summary.columns = [{ width: 43 }, { width: 32 }];
  const order = wb.addWorksheet('Заказ');
  order.addRow(['Позиция', 'Длина сваи, мм', 'Количество, шт.', 'Целая секция, мм', 'Заготовка в раскрое, мм', 'Стыков, шт.', 'Пластин, шт.']);
  result.config.rows.forEach((r, i) => {
    const [first, second] = pileParts(r.length);
    order.addRow([i + 1, r.length, r.quantity, second ? first : null, second ?? first, second ? r.quantity : 0, second ? r.quantity * plates.perJoint : 0]);
  });
  order.columns = [{ width: 15 }, ...Array.from({ length: 6 }, () => ({ width: 22 }))];
  const schemes = wb.addWorksheet('Схемы'); schemes.addRow(['Схема', 'Количество труб', 'Длины заготовок, мм', 'Занято с зазорами, мм / труба', 'Пластин, шт. / труба', 'Свободный остаток, мм / труба', 'Зазоры, мм / труба']);
  groupBins(result.bins, result.byLength).forEach((g, i) => schemes.addRow([i + 1, g.quantity, g.blocks.map(b => fmt(b.length)).join(' + '), g.occupied, g.plateCut?.quantity ?? 0, g.plateCut?.remaining ?? g.offcut, g.gapLength]));
  schemes.columns = [{ width: 12 }, { width: 22 }, { width: 60 }, { width: 34 }, { width: 28 }, { width: 36 }, { width: 24 }];
  const detail = wb.addWorksheet('Детали'); detail.addRow(['Труба', 'Позиция заказа', 'ID сваи', 'Часть', 'Длина, мм', 'Начало, мм', 'Конец, мм']);
  for (const bin of result.bins) {
    for (const {block, start, end} of cutPositions(bin.blocks)) {
      const m = block.members[0];
      detail.addRow([bin.number, m.row, m.pileId, `${m.part} / ${m.partCount}`, m.length, start, end]);
    }
  }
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
  if (painting) {
    const sheet = wb.addWorksheet('Покраска');
    sheet.addRow(['Покраска']);
    addConsumptionRows(sheet, 'Краска', painting, 'Длина окраски');
    sheet.addRow([]);
    addConsumptionRows(sheet, 'Дробь', painting.shot, 'Длина сваи');
    sheet.columns = [12, 21, 12, 23, 23, 27, 27].map(width => ({ width }));
    for (const index of [4, 5, 6, 7]) sheet.getColumn(index).numFmt = '0.000###';
  }
  if (labor) {
    const sheet = wb.addWorksheet('Порезка');
    sheet.addRow(['Длина сваи, мм', 'Свай, шт.', 'Заготовка в раскрое, мм', 'На трубу, шт.', 'Подача и установка, мин', 'Рез наконечника, мин',
      'Рез пластин, мин', 'Рез всего, мин', 'Кран, мин', 'Норма на сваю, мин', 'На партию, мин']);
    for (const p of labor.positions) {
      sheet.addRow([p.length, p.quantity, p.cutLength, p.piecesPerPipe, p.setupMinutes, labor.tipCutMinutes,
        p.plateCutMinutes, p.cutMinutes, CUTTING_NORMS.craneMinutes, p.minutesPerPile, p.minutes]);
    }
    sheet.addRow(['Итого', null, null, null, null, null, null, null, null, null, labor.minutes]).font = { bold: true };
    sheet.columns = [20, 12, 25, 25, 28, 27, 21, 19, 16, 25, 21].map(width => ({ width }));
    for (let index = 5; index <= sheet.columns.length; index++) sheet.getColumn(index).numFmt = '0.000';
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
